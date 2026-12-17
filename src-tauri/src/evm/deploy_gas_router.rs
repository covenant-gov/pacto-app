//! Factory deploy gas routing: global topHat sponsorship for eligible members, else EOA.

use alloy::network::EthereumWallet;
use alloy::network::TransactionBuilder;
use std::str::FromStr;

use alloy::primitives::{Address, TxHash, U256};
use alloy::providers::Provider;
use alloy::rpc::types::TransactionReceipt;
use tauri::{AppHandle, Runtime};

use super::global_paymaster::required_global_pool_balance;
use super::global_sponsor_userop::send_sponsored_global_factory_userop;
use super::global_sponsored_fee_ledger::{self, LANE_FACTORY};
use super::gov_read::rpc_urls_or_default;
use super::gov_sponsor_path::{select_gov_sponsor_path, GovSponsorPath};
use super::pacto_chain_config;
use super::rpc::signer::load_squad_roster_embedded_signer;
use super::rpc::{
    connect_read_provider, connect_signing_provider, contract_call_request, send_and_confirm,
    wait_for_transaction_receipt, wallet_err_json, wallet_err_json_with_tx_hash,
};
use super::sponsor_preflight::{
    factory_target_allowed, global_factory_path_ok, global_pool_headroom_ok, read_eligible_member,
    read_global_pool_spendable,
};
use super::sponsor_userop::{
    call_gas_ceiling_for_calldata, call_gas_with_margin, estimate_call_gas,
    factory_userop_too_large_error, fallback_max_fee, is_bundler_gas_limit_error,
    is_hard_sponsor_preflight_error, is_soft_sponsor_config_error, roster_native_balance_wei,
    wait_for_user_operation_receipt,
};
use super::userop::{userop_placeholder_max_cost_wei, UseropPlaceholderLane};
use super::wallet_chain_config::WalletNetworkConfig;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FactoryCallOutcome {
    pub receipt: TransactionReceipt,
    /// `self_funded` or `global_sponsored`.
    pub funded_by: String,
}

/// Parent-scoped roster id for global sponsorship probes; omit for non-squad deploys.
pub struct FactoryRouteContext<'a> {
    pub roster_parent_id: Option<&'a str>,
    pub eoa_pay_signer: Address,
    pub eoa_wallet: EthereumWallet,
}

pub async fn send_factory_call<R: Runtime>(
    app: AppHandle<R>,
    net: &WalletNetworkConfig,
    ctx: FactoryRouteContext<'_>,
    factory: Address,
    calldata: Vec<u8>,
    value_wei: U256,
    rpc_urls: Option<Vec<String>>,
    confirm_timeout: &str,
) -> Result<FactoryCallOutcome, String> {
    let urls = rpc_urls_or_default(net, rpc_urls.clone());
    if urls.is_empty() {
        return Err(wallet_err_json("RPC_CONFIG", "no RPC URL configured", None));
    }

    let read_provider = connect_read_provider(&urls).await?;
    let gas_required =
        estimate_eoa_gas_cost_wei(&read_provider, ctx.eoa_pay_signer, factory, &calldata).await;
    let eoa_total = gas_required + value_wei;
    let pay_balance = roster_native_balance_wei(&read_provider, ctx.eoa_pay_signer).await?;
    let eoa_can_pay = pay_balance >= eoa_total;

    let mut factory_block: Option<String> = None;
    let (eligible_member, global_factory_ok) = match ctx.roster_parent_id {
        Some(pid) => {
            let (roster_signer, _) = load_squad_roster_embedded_signer(app.clone(), pid).await?;
            let roster = roster_signer.address();
            let global_addrs = pacto_chain_config::global_username_sponsor_addresses(&net.key);
            match global_addrs.as_ref() {
                Ok(addrs) => {
                    let eligible =
                        read_eligible_member(&read_provider, addrs.pacto_username_nft, roster)
                            .await?
                            .is_some();
                    let global_ok = if eligible {
                        match super::sponsor_userop::sponsored_userop_probe_max_fee(&app, &net.key)
                            .await
                        {
                            Ok(max_fee) => {
                                let placeholder_max_cost = userop_placeholder_max_cost_wei(
                                    &calldata,
                                    UseropPlaceholderLane::FactoryTarget,
                                    max_fee,
                                );
                                let ok = global_factory_path_ok(
                                    &read_provider,
                                    addrs,
                                    roster,
                                    factory,
                                    placeholder_max_cost,
                                )
                                .await?;
                                if !ok {
                                    factory_block = Some(
                                        factory_probe_block_reason(
                                            &read_provider,
                                            addrs,
                                            factory,
                                            placeholder_max_cost,
                                        )
                                        .await,
                                    );
                                }
                                ok
                            }
                            Err(e) => {
                                factory_block = Some(e);
                                false
                            }
                        }
                    } else {
                        false
                    };
                    (eligible, global_ok)
                }
                Err(_) => (false, false),
            }
        }
        None => (false, false),
    };

    let selected = select_gov_sponsor_path(eligible_member, false, global_factory_ok, eoa_can_pay);

    if selected == GovSponsorPath::GlobalTopHat {
        let pid = ctx.roster_parent_id.ok_or_else(|| {
            wallet_err_json(
                "MISSING_PARENT",
                "parentId is required for global sponsored factory deploy",
                None,
            )
        })?;
        match send_sponsored_global_factory_userop(
            app.clone(),
            &net.key,
            pid,
            factory,
            calldata.clone(),
            value_wei,
            rpc_urls,
        )
        .await
        {
            Ok(send) => {
                let actor = ctx.eoa_pay_signer;
                return finish_sponsored_factory_call(
                    &app,
                    pid,
                    net,
                    actor,
                    factory,
                    &calldata,
                    &read_provider,
                    &send,
                    confirm_timeout,
                )
                .await
                .map(|receipt| FactoryCallOutcome {
                    receipt,
                    funded_by: "global_sponsored".to_string(),
                });
            }
            Err(e) if is_soft_sponsor_config_error(&e) => {
                return Err(wallet_err_json(
                    "SPONSOR_PATH_UNAVAILABLE",
                    format!(
                        "Global sponsored factory deploy is not fully configured ({e}). Fund the roster key or save a Pimlico API key under Settings → EVM → Sponsored gas (Pimlico)."
                    ),
                    None,
                ));
            }
            Err(e) if is_hard_sponsor_preflight_error(&e) => return Err(e),
            Err(e) if is_bundler_gas_limit_error(&e) => {
                if eoa_can_pay {
                    // Pimlico will not take this factory UserOp; funded EOA can.
                } else {
                    return Err(factory_userop_too_large_error());
                }
            }
            Err(e) if !eoa_can_pay => return Err(e),
            Err(_) => {
                // Fall through to self-funded EOA only when the payer can cover gas.
            }
        }
    }

    if selected == GovSponsorPath::Fail {
        if eligible_member {
            if let Some(err) = factory_block {
                return Err(err);
            }
            return Err(wallet_err_json(
                "SPONSOR_PATH_UNAVAILABLE",
                format!(
                    "eligible username member has no gas path for this factory call (global factory ok={global_factory_ok}, eoa can pay={eoa_can_pay}, value wei={value_wei})"
                ),
                None,
            ));
        }
        return Err(wallet_err_json(
            "INSUFFICIENT_FUNDS",
            format!(
                "signer holds {pay_balance} wei but this factory call needs ~{eoa_total} wei (gas + msg.value), and global sponsorship is unavailable"
            ),
            None,
        ));
    }

    let provider = connect_signing_provider(&urls, ctx.eoa_wallet).await?;
    let tx = contract_call_request(factory, calldata).with_value(value_wei);
    let receipt = send_and_confirm(&provider, tx, confirm_timeout).await?;
    Ok(FactoryCallOutcome {
        receipt,
        funded_by: "self_funded".to_string(),
    })
}

async fn finish_sponsored_factory_call<R: Runtime, P: Provider>(
    app: &AppHandle<R>,
    parent_id: &str,
    net: &WalletNetworkConfig,
    actor: Address,
    factory: Address,
    calldata: &[u8],
    provider: &P,
    send: &super::sponsor_userop::SponsoredUserOpSend,
    confirm_timeout: &str,
) -> Result<TransactionReceipt, String> {
    let userop_receipt =
        wait_for_user_operation_receipt(&send.bundler_url, &send.user_op_hash).await?;
    if !userop_receipt.success {
        return Err(wallet_err_json_with_tx_hash(
            "USEROP_FAILED",
            format!(
                "sponsored factory UserOp {} was included but reverted (tx {})",
                send.user_op_hash, userop_receipt.tx_hash
            ),
            None,
            userop_receipt.tx_hash.clone(),
        ));
    }
    if let Some(amount_wei) = userop_receipt.actual_gas_cost_wei.as_ref() {
        global_sponsored_fee_ledger::persist_global_sponsored_fee_usage(
            app,
            LANE_FACTORY,
            Some(parent_id),
            &net.key,
            net.chain_id,
            actor,
            factory,
            calldata,
            &send.user_op_hash,
            &userop_receipt.tx_hash,
            amount_wei,
        );
    } else {
        log::warn!(
            target: "pacto_wallet",
            "sponsored factory UserOp {} succeeded without actualGasCost; skipping global fee ledger row",
            send.user_op_hash
        );
    }
    let hash = TxHash::from_str(userop_receipt.tx_hash.as_str()).map_err(|_| {
        wallet_err_json(
            "USEROP_RECEIPT",
            "invalid L1 transaction hash from bundler receipt",
            None,
        )
    })?;
    wait_for_transaction_receipt(provider, hash, confirm_timeout).await
}

async fn factory_probe_block_reason<P: Provider>(
    provider: &P,
    addrs: &pacto_chain_config::GlobalUsernameSponsorAddresses,
    factory: Address,
    placeholder_max_cost: U256,
) -> String {
    match factory_target_allowed(provider, addrs.sponsor_policy_registry, factory).await {
        Ok(false) => {
            return wallet_err_json(
                "SPONSOR_POLICY_READ",
                format!(
                    "factory target {factory:#x} is not allowed by the sponsor policy registry"
                ),
                None,
            );
        }
        Err(e) => return e,
        Ok(true) => {}
    }
    if let Err(e) = super::userop::paymaster_entry_point_deposit_preflight(
        provider,
        addrs.entry_point,
        addrs.pacto_global_paymaster,
        placeholder_max_cost,
    )
    .await
    {
        return e;
    }
    let spendable = read_global_pool_spendable(provider, addrs.global_sponsor_pool)
        .await
        .unwrap_or(U256::ZERO);
    let need = required_global_pool_balance(placeholder_max_cost);
    if !global_pool_headroom_ok(provider, addrs.global_sponsor_pool, placeholder_max_cost)
        .await
        .unwrap_or(false)
    {
        return wallet_err_json(
            "USERNAME_POOL_LOW",
            format!(
                "global sponsor pool spendable {spendable} wei is below required headroom {need} wei for this factory UserOp"
            ),
            None,
        );
    }
    wallet_err_json(
        "SPONSOR_PATH_UNAVAILABLE",
        "eligible username member has no global factory gas path",
        None,
    )
}

async fn estimate_eoa_gas_cost_wei<P: Provider>(
    provider: &P,
    from: Address,
    to: Address,
    calldata: &[u8],
) -> U256 {
    let gas = estimate_call_gas(provider, from, to, calldata)
        .await
        .map(call_gas_with_margin)
        .unwrap_or_else(|| call_gas_ceiling_for_calldata(calldata));
    let max_fee = provider
        .estimate_eip1559_fees()
        .await
        .map(|fees| fees.max_fee_per_gas)
        .unwrap_or(fallback_max_fee());
    U256::from(gas) * U256::from(max_fee)
}

#[cfg(test)]
mod tests {
    use crate::evm::gov_sponsor_path::{
        fallback_paths_after, gov_path_attempt_order, select_gov_sponsor_path, GovSponsorPath,
    };
    use crate::evm::sponsor_userop::{
        factory_userop_too_large_error, is_bundler_gas_limit_error, is_soft_sponsor_config_error,
        wallet_error_code,
    };

    #[test]
    fn soft_sponsor_config_classification() {
        let soft = |code: &str| format!(r#"{{"code":"{code}","message":"x"}}"#);
        assert!(is_soft_sponsor_config_error(&soft("BUNDLER_CONFIG")));
        assert!(!is_soft_sponsor_config_error(&soft("INSUFFICIENT_FUNDS")));
    }

    #[test]
    fn factory_router_skips_squad_arm() {
        assert_eq!(
            select_gov_sponsor_path(true, false, true, true),
            GovSponsorPath::GlobalTopHat
        );
        assert_eq!(
            select_gov_sponsor_path(true, false, false, true),
            GovSponsorPath::Eoa
        );
        assert_eq!(
            select_gov_sponsor_path(false, false, false, true),
            GovSponsorPath::Eoa
        );
        assert_eq!(
            select_gov_sponsor_path(false, false, true, false),
            GovSponsorPath::Fail
        );
    }

    #[test]
    fn factory_bundler_gas_cap_maps_to_funded_signer_when_broke() {
        let err = r#"{"code":"BUNDLER_GAS_LIMIT","message":"User operation gas limits exceeded the max gas per userOp: 16794127 > 16000000"}"#;
        assert!(is_bundler_gas_limit_error(err));
        let mapped = factory_userop_too_large_error();
        assert_eq!(
            wallet_error_code(&mapped).as_deref(),
            Some("FACTORY_USEROP_TOO_LARGE")
        );
        assert!(mapped.to_lowercase().contains("fund the paying key"));
    }

    #[test]
    fn factory_global_failure_falls_through_to_eoa_arm() {
        assert_eq!(
            fallback_paths_after(true, GovSponsorPath::GlobalTopHat),
            vec![GovSponsorPath::Eoa]
        );
        assert_eq!(
            gov_path_attempt_order(true, false, true, false),
            vec![GovSponsorPath::GlobalTopHat]
        );
    }
}
