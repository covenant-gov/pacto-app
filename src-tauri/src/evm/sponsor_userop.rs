//! ERC-4337 sponsored governance writes via PactoSponsorPaymaster.
//! See pacto-squad-sponsor `docs/DESKTOP_CLIENT_INTEGRATION.md`.

use alloy::primitives::{Address, Bytes, Uint, B256, U256};
use alloy::providers::Provider;
use alloy::signers::Signer;
use alloy::sol_types::SolCall;
use serde::Serialize;
use serde_json::Value;
use std::str::FromStr;
use tauri::{AppHandle, Runtime};

use super::contracts::pacto_sponsor::ISquadSponsorBase::{
    isEligibleCall, paymasterCall, spendablePoolWeiCall,
};
use super::gov_read::rpc_urls_or_default;
use super::pacto_chain_config;
use super::rpc::call::eth_call_decode;
use super::rpc::signer::load_squad_roster_embedded_signer;
use super::rpc::{connect_read_provider, fold_gov_rpc_urls, parse_address, wallet_err_json};
use super::sponsor_paymaster::{encode_paymaster_and_data, required_pool_balance};
use super::squad_sponsor_common::{read_squad_record, squad_id_from_parent_id};
use super::userop::{
    estimate_sponsored_userop, finalize_sponsored_userop_chain,
    paymaster_entry_point_deposit_preflight, resolve_eip7702_auth_for_sender,
    resolve_userop_probe_fees, resolve_userop_send_fees, userop_gas_ceilings, userop_max_cost_wei,
    IAccountExecute, IEntryPointV07, SponsoredUserOpBuild, SponsoredUserOpLane,
    UseropPlaceholderLane,
};
use super::wallet_chain_config;
use crate::db;

pub use super::userop::wait_for_user_operation_receipt;
#[allow(unused_imports)]
pub(crate) use super::userop::{
    apply_userop_gas_margin, apply_verification_gas_margin, bundler_cap_fallback_estimate,
    bundler_estimate_user_operation_gas, bundler_send_user_operation, bundler_userop_gas_cap,
    call_gas_ceiling_for_calldata, call_gas_with_margin, clamp_estimated_gas_to_bundler_cap,
    clamp_userop_gas_limits_to_cap, dummy_userop_signature, estimate_call_gas,
    factory_userop_too_large_error, fallback_call_gas_limit, fallback_max_fee,
    fallback_max_priority_fee, finalize_factory_userop_gas_limits, finalize_userop_gas_limits,
    heavy_call_gas_limit, is_bundler_gas_limit_error, pack_u128s,
    parse_user_operation_gas_price_response, paymaster_data, should_skip_estimate_calibrate,
    sign_eip7702_authorization, user_op_json, userop_gas_limit_sum, wallet_error_code,
    EstimatedUserOpGas, FinalGasLimits, UserOpParams,
};

pub fn erc4337_account_implementation(network_key: &str) -> Option<Address> {
    pacto_chain_config::erc4337_account_implementation(network_key)
}

/// Account SQLite settings key for an in-app Pimlico API key (never MLS / `.env`).
pub(crate) const PIMLICO_API_KEY_SETTING: &str = "pimlico_api_key";
const PIMLICO_ENC_PREFIX: &str = "enc:v1:";

/// EntryPoint v0.7 bundler URL: optional `BUNDLER_RPC_URL` override, else stored key, else `PIMLICO_API_KEY`.
/// Non-`https://` overrides error with `BUNDLER_CONFIG` (no URL echo).
#[cfg(test)]
pub fn bundler_rpc_url(network_key: &str) -> Result<Option<String>, String> {
    bundler_rpc_url_with_stored(network_key, None)
}

pub(crate) fn bundler_rpc_url_with_stored(
    network_key: &str,
    stored_key: Option<&str>,
) -> Result<Option<String>, String> {
    if let Some(url) = explicit_bundler_rpc_url()? {
        return Ok(Some(url));
    }
    Ok(pimlico_bundler_rpc_url_with_key(network_key, stored_key))
}

fn bundler_override_raw() -> Option<String> {
    std::env::var("BUNDLER_RPC_URL")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn host_is_alchemy(url: &str) -> bool {
    url::Url::parse(url)
        .ok()
        .and_then(|u| u.host_str().map(|h| h.to_ascii_lowercase()))
        .map(|h| h == "alchemy.com" || h.ends_with(".alchemy.com"))
        .unwrap_or(false)
}

fn explicit_bundler_rpc_url() -> Result<Option<String>, String> {
    let Some(url) = bundler_override_raw() else {
        return Ok(None);
    };
    if !url.starts_with("https://") {
        return Err(wallet_err_json(
            "BUNDLER_CONFIG",
            "BUNDLER_RPC_URL must be an https:// EntryPoint v0.7 bundler URL.",
            None,
        ));
    }
    if host_is_alchemy(&url) {
        return Err(wallet_err_json(
            "BUNDLER_CONFIG",
            "BUNDLER_RPC_URL must not be an Alchemy endpoint. Use PIMLICO_API_KEY (or a non-Alchemy EntryPoint v0.7 bundler).",
            None,
        ));
    }
    Ok(Some(url))
}

/// UI status only: no URLs or keys.
#[cfg(test)]
pub fn bundler_status_source(network_key: &str) -> &'static str {
    bundler_status_source_with_stored(network_key, None)
}

fn bundler_status_source_with_stored(network_key: &str, stored_key: Option<&str>) -> &'static str {
    if let Some(url) = bundler_override_raw() {
        if host_is_alchemy(&url) {
            return "blocked_alchemy_override";
        }
        if url.starts_with("https://") {
            return "pimlico";
        }
        return "none";
    }
    if pimlico_bundler_rpc_url_with_key(network_key, stored_key).is_some() {
        "pimlico"
    } else {
        "none"
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BundlerStatusDto {
    pub source: String,
    pub has_stored_key: bool,
    pub key_source: String,
    pub stored_key_last4: Option<String>,
}

fn bundler_key_source(stored_key: Option<&str>) -> &'static str {
    if bundler_override_raw().is_some() {
        return "override";
    }
    if stored_key
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .is_some()
    {
        return "stored";
    }
    if pimlico_env_key().is_some() {
        return "env";
    }
    "none"
}

fn stored_key_last4(raw: &str) -> Option<String> {
    let key = raw.trim();
    if key.len() < 4 {
        return None;
    }
    Some(key[key.len() - 4..].to_string())
}

#[tauri::command]
pub fn get_bundler_status<R: Runtime>(app: AppHandle<R>, network: String) -> BundlerStatusDto {
    let stored_key = load_stored_pimlico_key(&app);
    BundlerStatusDto {
        source: bundler_status_source_with_stored(&network, stored_key.as_deref()).to_string(),
        has_stored_key: stored_key.is_some(),
        key_source: bundler_key_source(stored_key.as_deref()).to_string(),
        stored_key_last4: stored_key.as_deref().and_then(stored_key_last4),
    }
}

fn validate_pimlico_api_key(raw: &str) -> Result<String, String> {
    let key = raw.trim();
    if key.is_empty() || key.chars().any(char::is_whitespace) {
        return Err(wallet_err_json(
            "BUNDLER_CONFIG",
            "Pimlico API key is empty.",
            None,
        ));
    }
    let lower = key.to_ascii_lowercase();
    if lower.contains("://") || lower.starts_with("http") || lower.contains("alchemy.com") {
        return Err(wallet_err_json(
            "BUNDLER_CONFIG",
            "Pimlico API key must not be a URL.",
            None,
        ));
    }
    Ok(key.to_string())
}

pub(crate) fn pimlico_enc_subkey(session: &[u8; 32]) -> [u8; 32] {
    use sha2::{Digest, Sha256};
    let mut hasher = Sha256::new();
    hasher.update(b"pacto/pimlico-api-key/v1");
    hasher.update(session);
    hasher.finalize().into()
}

pub(crate) fn encrypt_pimlico_plaintext_with_session(
    plaintext: &str,
    session: &[u8; 32],
) -> String {
    let hex = crate::crypto::encrypt_with_key(plaintext, &pimlico_enc_subkey(session));
    format!("{PIMLICO_ENC_PREFIX}{hex}")
}

pub(crate) fn decrypt_pimlico_stored_value(stored: &str, session: &[u8; 32]) -> Option<String> {
    let hex = stored.strip_prefix(PIMLICO_ENC_PREFIX)?;
    crate::crypto::decrypt_with_key(hex, &pimlico_enc_subkey(session)).ok()
}

fn encrypt_pimlico_api_key(plaintext: &str) -> Result<String, String> {
    let session = crate::current_encryption_key().ok_or_else(|| {
        wallet_err_json(
            "BUNDLER_CONFIG",
            "Unlock the app to save a Pimlico API key.",
            None,
        )
    })?;
    Ok(encrypt_pimlico_plaintext_with_session(plaintext, &session))
}

pub(crate) fn pimlico_stored_is_enc_v1(stored: &str) -> bool {
    stored.starts_with(PIMLICO_ENC_PREFIX)
}

pub(crate) fn plaintext_pimlico_key(raw: &str) -> Option<String> {
    validate_pimlico_api_key(raw).ok()
}

fn stored_pimlico_blob<R: Runtime>(app: &AppHandle<R>) -> Option<String> {
    db::get_sql_setting(app.clone(), PIMLICO_API_KEY_SETTING.to_string())
        .ok()
        .flatten()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

pub(crate) fn load_stored_pimlico_key<R: Runtime>(app: &AppHandle<R>) -> Option<String> {
    let blob = stored_pimlico_blob(app)?;
    if pimlico_stored_is_enc_v1(&blob) {
        let session = crate::current_encryption_key()?;
        return decrypt_pimlico_stored_value(&blob, &session);
    }
    let key = plaintext_pimlico_key(&blob)?;
    if let Some(session) = crate::current_encryption_key() {
        let wrapped = encrypt_pimlico_plaintext_with_session(&key, &session);
        let _ = db::set_sql_setting(app.clone(), PIMLICO_API_KEY_SETTING.to_string(), wrapped);
    }
    Some(key)
}

fn pimlico_env_key() -> Option<String> {
    std::env::var("PIMLICO_API_KEY")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn resolved_pimlico_key(stored_key: Option<&str>) -> Option<String> {
    stored_key
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .or_else(pimlico_env_key)
}

fn pimlico_bundler_rpc_url_with_key(network_key: &str, stored_key: Option<&str>) -> Option<String> {
    let key = resolved_pimlico_key(stored_key)?;
    let chain_id = pimlico_chain_id_for_network(network_key)?;
    Some(format!(
        "https://api.pimlico.io/v2/{chain_id}/rpc?apikey={key}"
    ))
}

/// Pimlico EP v0.7 bundler URL. Stored account key wins over `PIMLICO_API_KEY`.
#[cfg(test)]
fn pimlico_bundler_rpc_url(network_key: &str) -> Option<String> {
    pimlico_bundler_rpc_url_with_key(network_key, None)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum PimlicoKeyTestResult {
    Ok,
    InvalidKey,
    Unreachable,
    NotConfigured,
}

impl PimlicoKeyTestResult {
    fn as_str(self) -> &'static str {
        match self {
            Self::Ok => "ok",
            Self::InvalidKey => "invalid_key",
            Self::Unreachable => "unreachable",
            Self::NotConfigured => "not_configured",
        }
    }
}

#[derive(Serialize)]
pub struct PimlicoKeyTestDto {
    pub result: String,
}

fn json_rpc_error_is_invalid_key(value: &Value) -> bool {
    let Some(err) = value.get("error") else {
        return false;
    };
    let text = err.to_string().to_ascii_lowercase();
    text.contains("unauthorized")
        || text.contains("forbidden")
        || text.contains("invalid api")
        || text.contains("invalid key")
        || text.contains("api key")
}

fn classify_pimlico_probe(status: u16, body: &str) -> PimlicoKeyTestResult {
    if status == 401 || status == 403 {
        return PimlicoKeyTestResult::InvalidKey;
    }
    if !(200..300).contains(&status) {
        return PimlicoKeyTestResult::Unreachable;
    }
    let Ok(value) = serde_json::from_str::<Value>(body) else {
        return PimlicoKeyTestResult::Unreachable;
    };
    if json_rpc_error_is_invalid_key(&value) {
        return PimlicoKeyTestResult::InvalidKey;
    }
    if parse_user_operation_gas_price_response(&value).is_ok() {
        return PimlicoKeyTestResult::Ok;
    }
    PimlicoKeyTestResult::Unreachable
}

fn pimlico_save_gate(probe: PimlicoKeyTestResult, save_anyway: bool) -> Result<(), String> {
    match probe {
        PimlicoKeyTestResult::Ok => Ok(()),
        PimlicoKeyTestResult::Unreachable if save_anyway => Ok(()),
        PimlicoKeyTestResult::InvalidKey | PimlicoKeyTestResult::NotConfigured => {
            Err(wallet_err_json(
                "PIMLICO_INVALID_KEY",
                "Pimlico rejected this API key.",
                None,
            ))
        }
        PimlicoKeyTestResult::Unreachable => Err(wallet_err_json(
            "PIMLICO_UNREACHABLE",
            "Could not reach Pimlico to check this key.",
            None,
        )),
    }
}

fn pimlico_sepolia_rpc_url(key: &str) -> String {
    format!("https://api.pimlico.io/v2/11155111/rpc?apikey={key}")
}

#[cfg(test)]
thread_local! {
    static PIMLICO_PROBE_OVERRIDE: std::cell::Cell<Option<PimlicoKeyTestResult>> =
        const { std::cell::Cell::new(None) };
}

async fn probe_pimlico_url(url: &str) -> PimlicoKeyTestResult {
    #[cfg(test)]
    {
        if let Some(over) = PIMLICO_PROBE_OVERRIDE.with(|c| c.get()) {
            return over;
        }
    }
    match super::userop::transport::pimlico_key_probe(url).await {
        Err(()) => PimlicoKeyTestResult::Unreachable,
        Ok(http) => classify_pimlico_probe(http.status, &http.body),
    }
}

async fn probe_candidate_pimlico_key(key: &str) -> PimlicoKeyTestResult {
    probe_pimlico_url(&pimlico_sepolia_rpc_url(key)).await
}

fn candidate_key_test_result(raw: &str) -> Option<PimlicoKeyTestResult> {
    match validate_pimlico_api_key(raw) {
        Err(_) => Some(PimlicoKeyTestResult::InvalidKey),
        Ok(_) => None,
    }
}

#[tauri::command]
pub async fn test_pimlico_api_key<R: Runtime>(
    app: AppHandle<R>,
    key: Option<String>,
    network: Option<String>,
) -> Result<PimlicoKeyTestDto, String> {
    let result = match key.as_deref() {
        Some(raw) => {
            if let Some(invalid) = candidate_key_test_result(raw) {
                invalid
            } else {
                let key = raw.trim();
                probe_candidate_pimlico_key(key).await
            }
        }
        None => {
            let network = network.as_deref().unwrap_or("sepolia");
            let stored = load_stored_pimlico_key(&app);
            match bundler_rpc_url_with_stored(network, stored.as_deref()) {
                Ok(Some(url)) => probe_pimlico_url(&url).await,
                Ok(None) | Err(_) => PimlicoKeyTestResult::NotConfigured,
            }
        }
    };
    Ok(PimlicoKeyTestDto {
        result: result.as_str().to_string(),
    })
}

#[tauri::command]
pub async fn set_pimlico_api_key<R: Runtime>(
    app: AppHandle<R>,
    key: String,
    save_anyway: Option<bool>,
) -> Result<(), String> {
    let key = validate_pimlico_api_key(&key)?;
    crate::account_manager::get_current_account().map_err(|_| {
        wallet_err_json("BUNDLER_CONFIG", "Sign in to save a Pimlico API key.", None)
    })?;
    let probe = probe_candidate_pimlico_key(&key).await;
    pimlico_save_gate(probe, save_anyway.unwrap_or(false))?;
    let stored = encrypt_pimlico_api_key(&key)?;
    db::set_sql_setting(app, PIMLICO_API_KEY_SETTING.to_string(), stored)
}

#[tauri::command]
pub fn clear_pimlico_api_key<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    db::remove_setting(app, PIMLICO_API_KEY_SETTING.to_string()).map(|_| ())
}

fn pimlico_chain_id_for_network(network_key: &str) -> Option<u64> {
    match network_key.trim().to_lowercase().as_str() {
        "sepolia" | "local" | "anvil" | "hardhat" => Some(11155111),
        _ => None,
    }
}

pub async fn roster_native_balance_wei<P: Provider>(
    provider: &P,
    roster: Address,
) -> Result<U256, String> {
    provider.get_balance(roster).await.map_err(|e| {
        wallet_err_json(
            "RPC_BALANCE",
            crate::evm::wallet_security::redact_urls_in_text(&e.to_string()),
            None,
        )
    })
}

const WAR_GAME_MODULE_KEYS: [&str; 5] = [
    "safe",
    "quartermaster",
    "mutinyModule",
    "treasuryAuthority",
    "squadAdminProxy",
];

/// Active war-game stack: UserOps must encode `gameSquadId`, not parent keccak.
#[derive(Clone, Debug)]
pub struct WarGameUserOpContext {
    pub game_squad_id: B256,
    modules: Vec<Address>,
}

impl WarGameUserOpContext {
    pub fn targets(&self, to: Address) -> bool {
        self.modules.iter().any(|a| *a == to)
    }
}

pub fn parse_war_game_userop_context(payload: &str) -> Option<WarGameUserOpContext> {
    let v: serde_json::Value = serde_json::from_str(payload).ok()?;
    let status = v
        .get("status")
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .trim();
    if !status.eq_ignore_ascii_case("active") {
        return None;
    }
    let id_raw = v.get("gameSquadId").and_then(|x| x.as_str())?;
    let game_squad_id = B256::from_str(id_raw.trim()).ok()?;
    let mut modules = Vec::with_capacity(WAR_GAME_MODULE_KEYS.len());
    for key in WAR_GAME_MODULE_KEYS {
        let raw = v.get(key).and_then(|x| x.as_str())?;
        let addr = parse_address(raw).ok()?;
        if addr.is_zero() {
            return None;
        }
        modules.push(addr);
    }
    Some(WarGameUserOpContext {
        game_squad_id,
        modules,
    })
}

/// Paymaster `squadId`: war-game module writes use the round id; production stays parent keccak.
pub fn resolve_sponsored_squad_id(
    parent_id: &str,
    to: Address,
    wargame_payload: Option<&str>,
) -> B256 {
    if let Some(ctx) = wargame_payload.and_then(parse_war_game_userop_context) {
        if ctx.targets(to) {
            return ctx.game_squad_id;
        }
    }
    squad_id_from_parent_id(parent_id)
}

pub async fn sponsor_eligibility_preflight<P: Provider>(
    provider: &P,
    factory: Address,
    expected_paymaster: Address,
    squad_id: B256,
    member: Address,
    estimated_max_cost_wei: U256,
) -> Result<(Address, B256), String> {
    let (sponsor, _variant, _hat) = read_squad_record(provider, factory, squad_id)
        .await
        .map_err(|e| wallet_err_json("SPONSOR_LOOKUP", e, None))?;
    let clone_paymaster: Address = eth_call_decode(provider, sponsor, &paymasterCall {})
        .await
        .map_err(|e| wallet_err_json("SPONSOR_READ", e, None))?;
    if clone_paymaster != expected_paymaster {
        return Err(wallet_err_json(
            "SPONSOR_PAYMASTER_MISMATCH",
            format!(
                "squad sponsor clone paymaster ({clone_paymaster:#x}) does not match the address book ({expected_paymaster:#x}). After a factory redeploy, recreate the squad sponsor (old clones are not migratable)."
            ),
            None,
        ));
    }
    let eligible: bool = eth_call_decode(provider, sponsor, &isEligibleCall { member })
        .await
        .map_err(|e| wallet_err_json("SPONSOR_READ", e, None))?;
    if !eligible {
        return Err(wallet_err_json(
            "SPONSOR_INELIGIBLE",
            "roster address is not eligible for gas sponsorship (hat or Ext permit)",
            None,
        ));
    }
    let pool: U256 = eth_call_decode(provider, sponsor, &spendablePoolWeiCall {})
        .await
        .map_err(|e| wallet_err_json("SPONSOR_READ", e, None))?;
    let need = required_pool_balance(estimated_max_cost_wei);
    if pool < need {
        return Err(wallet_err_json(
            "SPONSOR_POOL_LOW",
            format!("sponsor spendablePoolWei {pool} below required headroom {need}"),
            None,
        ));
    }
    Ok((sponsor, squad_id))
}

/// Result of a successful sponsored UserOp submit (before receipt poll).
pub struct SponsoredUserOpSend {
    pub user_op_hash: String,
    /// Bundler that accepted the UserOp — use this for `eth_getUserOperationReceipt`.
    pub bundler_url: String,
}

/// Pimlico `standard` max fee for route eligibility probes.
pub(crate) async fn sponsored_userop_probe_max_fee<R: Runtime>(
    app: &AppHandle<R>,
    network_key: &str,
) -> Result<u128, String> {
    let stored = load_stored_pimlico_key(app);
    let url = bundler_rpc_url_with_stored(network_key, stored.as_deref())?.ok_or_else(|| {
        wallet_err_json(
            "BUNDLER_CONFIG",
            "Pimlico pricing is unavailable for the sponsored route probe.",
            None,
        )
    })?;
    resolve_userop_probe_fees(&url)
        .await
        .map(|(_, max_fee)| max_fee)
}

/// Attempt a sponsored UserOp; returns EntryPoint userOp hash + accepting bundler on success.
pub async fn send_sponsored_gov_userop<R: Runtime>(
    app: AppHandle<R>,
    network: &str,
    parent_id: &str,
    to: Address,
    calldata: Vec<u8>,
    rpc_urls: Option<Vec<String>>,
) -> Result<SponsoredUserOpSend, String> {
    let net_key = network.to_lowercase();
    let stored_key = load_stored_pimlico_key(&app);
    let bundler = bundler_rpc_url_with_stored(&net_key, stored_key.as_deref())?.ok_or_else(|| {
        wallet_err_json(
            "BUNDLER_CONFIG",
            "Save a Pimlico API key under Settings → EVM → Sponsored gas (Pimlico), or set PIMLICO_API_KEY (or BUNDLER_RPC_URL), for an EntryPoint v0.7 bundler when the roster key has no ETH.",
            None,
        )
    })?;
    let account_impl = erc4337_account_implementation(network).ok_or_else(|| {
        wallet_err_json(
            "ERC4337_ACCOUNT_CONFIG",
            "Missing EIP-7702 account implementation for this network (address book erc4337.accountImplementation, or PACTO_ERC4337_ACCOUNT_IMPL).",
            None,
        )
    })?;

    let Some(net) = wallet_chain_config::network_by_key(&net_key) else {
        return Err(wallet_err_json(
            "UNSUPPORTED_NETWORK",
            format!("Unknown network: {network}"),
            None,
        ));
    };
    let wargame_payload = db::pacto_gov_wargame_payload_for_parent(&app, parent_id)
        .ok()
        .flatten();
    let stack = crate::evm::access_control::GovStack::for_wargame_target_corroborated(
        &app,
        parent_id,
        to,
        rpc_urls.clone(),
    )
    .await?;
    let is_wargame_op = stack == crate::evm::access_control::GovStack::WarGame;
    if !db::parent_has_sponsor_infra(&app, parent_id).unwrap_or(false) && !is_wargame_op {
        return Err(wallet_err_json(
            "SPONSOR_REQUIRED",
            "Deploy squad sponsor before sponsored governance writes.",
            None,
        ));
    }
    let squad_id = if is_wargame_op {
        resolve_sponsored_squad_id(parent_id, to, wargame_payload.as_deref())
    } else {
        squad_id_from_parent_id(parent_id)
    };

    let addrs = pacto_chain_config::squad_sponsor_deploy_addresses(&net.key)
        .map_err(|e| wallet_err_json("SPONSOR_CONFIG", e, None))?;
    let urls = rpc_urls_or_default(net, rpc_urls);
    if urls.is_empty() {
        return Err(wallet_err_json("RPC_CONFIG", "no RPC URL configured", None));
    }

    let (signer, _wallet) = load_squad_roster_embedded_signer(app.clone(), parent_id).await?;
    let member = signer.address();

    let (max_priority, max_fee) = resolve_userop_send_fees(&bundler).await;

    let ceilings = userop_gas_ceilings(&calldata, UseropPlaceholderLane::Squad);
    let placeholder_max_cost = userop_max_cost_wei(
        ceilings.call,
        ceilings.verification,
        ceilings.pre_verification,
        max_fee,
        ceilings.pm_verification,
        ceilings.pm_post,
    );
    let execute_calldata = IAccountExecute::executeCall {
        dest: to,
        value: U256::ZERO,
        data: Bytes::from(calldata),
    }
    .abi_encode();
    let paymaster = addrs.pacto_sponsor_paymaster;
    let entry_point = addrs.entry_point;
    let factory = addrs.squad_sponsor_factory;

    // Chain reads and getUserOpHash rotate. Pimlico estimate errors and the bundler send do not.
    let user_op = fold_gov_rpc_urls!(&urls, 0, "gov_sponsored", url_idx, {
        let read_provider = connect_read_provider(&urls[url_idx..]).await?;
        let chain = read_squad_sponsored_chain(
            &read_provider,
            &signer,
            factory,
            paymaster,
            entry_point,
            squad_id,
            member,
            placeholder_max_cost,
            net.chain_id,
            account_impl,
        )
        .await?;
        let build = SponsoredUserOpBuild {
            sender: member,
            nonce: chain.nonce,
            call_data: &execute_calldata,
            entry_point,
            paymaster,
            max_fee,
            max_priority,
            eip7702_auth: chain.eip7702_auth,
        };
        let sponsor = chain.sponsor;
        let resolved_squad_id = chain.squad_id;
        let encode = move |pm_v: u128, pm_post: u128| {
            encode_paymaster_and_data(paymaster, resolved_squad_id, sponsor, member, pm_v, pm_post)
                .to_vec()
        };
        let limits = estimate_sponsored_userop(
            &bundler,
            &build,
            ceilings,
            SponsoredUserOpLane::Small,
            "sponsored",
            &encode,
        )
        .await?;
        finalize_sponsored_userop_chain(
            &read_provider,
            &signer,
            &build,
            limits,
            &encode,
            |max_cost| {
                let provider = &read_provider;
                async move {
                    sponsor_eligibility_preflight(
                        provider,
                        factory,
                        paymaster,
                        resolved_squad_id,
                        member,
                        max_cost,
                    )
                    .await
                    .map(|_| ())
                }
            },
        )
        .await
    })?;
    let user_op_hash = bundler_send_user_operation(&bundler, &user_op, entry_point).await?;
    Ok(SponsoredUserOpSend {
        user_op_hash,
        bundler_url: bundler,
    })
}

struct SquadSponsoredChain {
    sponsor: Address,
    squad_id: B256,
    nonce: U256,
    eip7702_auth: Option<serde_json::Value>,
}

async fn read_squad_sponsored_chain<P, S>(
    provider: &P,
    signer: &S,
    factory: Address,
    paymaster: Address,
    entry_point: Address,
    squad_id: B256,
    member: Address,
    placeholder_max_cost: U256,
    chain_id: u64,
    account_impl: Address,
) -> Result<SquadSponsoredChain, String>
where
    P: Provider,
    S: Signer + Sync,
{
    paymaster_entry_point_deposit_preflight(provider, entry_point, paymaster, placeholder_max_cost)
        .await?;
    let (sponsor, squad_id) = sponsor_eligibility_preflight(
        provider,
        factory,
        paymaster,
        squad_id,
        member,
        placeholder_max_cost,
    )
    .await?;
    let nonce: U256 = eth_call_decode(
        provider,
        entry_point,
        &IEntryPointV07::getNonceCall {
            sender: member,
            key: Uint::<192, 3>::from(0u64),
        },
    )
    .await
    .map_err(|e| wallet_err_json("ENTRY_POINT_NONCE", e, None))?;
    let code = provider.get_code_at(member).await.map_err(|e| {
        wallet_err_json(
            "RPC_CODE",
            crate::evm::wallet_security::redact_urls_in_text(&e.to_string()),
            None,
        )
    })?;
    let eip7702_auth = resolve_eip7702_auth_for_sender(
        provider,
        signer,
        member,
        code.as_ref(),
        chain_id,
        account_impl,
    )
    .await?;
    Ok(SquadSponsoredChain {
        sponsor,
        squad_id,
        nonce,
        eip7702_auth,
    })
}

pub(crate) fn is_soft_sponsor_config_error(err: &str) -> bool {
    matches!(
        wallet_error_code(err).as_deref(),
        Some("BUNDLER_CONFIG" | "ERC4337_ACCOUNT_CONFIG")
    )
}

/// Missing bundler stays `BUNDLER_CONFIG` so the UI can open Settings.
/// Other soft config errors become `SPONSOR_PATH_UNAVAILABLE`.
pub(crate) fn surface_soft_sponsor_config_error(
    err: String,
    unavailable_message: String,
) -> String {
    if wallet_error_code(&err).as_deref() == Some("BUNDLER_CONFIG") {
        return err;
    }
    wallet_err_json("SPONSOR_PATH_UNAVAILABLE", unavailable_message, None)
}

/// Preflight failures that EOA fallback cannot fix; surface to the user instead of continuing.
pub(crate) fn is_hard_sponsor_preflight_error(err: &str) -> bool {
    matches!(
        wallet_error_code(err).as_deref(),
        Some(
            "USERNAME_POOL_LOW"
                | "SPONSOR_POOL_LOW"
                | "PAYMASTER_DEPOSIT_LOW"
                | "PAYMASTER_STAKE_LOW"
                | "SPONSOR_POLICY_READ"
                | "BUNDLER_FEE"
        )
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::evm::sponsor_paymaster::paymaster_data_offset;
    use crate::evm::squad_sponsor_common::squad_id_from_parent_id;
    use alloy::primitives::{address, b256, B256};
    use serde_json::json;

    #[test]
    fn hard_sponsor_preflight_classification() {
        let err = |code: &str| format!(r#"{{"code":"{code}","message":"x"}}"#);
        assert!(is_hard_sponsor_preflight_error(&err("USERNAME_POOL_LOW")));
        assert!(is_hard_sponsor_preflight_error(&err(
            "PAYMASTER_DEPOSIT_LOW"
        )));
        assert!(is_hard_sponsor_preflight_error(&err("BUNDLER_FEE")));
        assert!(!is_hard_sponsor_preflight_error(&err("BUNDLER_CONFIG")));
        assert!(is_soft_sponsor_config_error(&err("BUNDLER_CONFIG")));
        let bundler = err("BUNDLER_CONFIG");
        let surfaced = surface_soft_sponsor_config_error(bundler.clone(), "wrapped".into());
        assert_eq!(surfaced, bundler);
        assert_eq!(
            wallet_error_code(&surfaced).as_deref(),
            Some("BUNDLER_CONFIG")
        );
        let wrapped =
            surface_soft_sponsor_config_error(err("ERC4337_ACCOUNT_CONFIG"), "no impl".into());
        assert_eq!(
            wallet_error_code(&wrapped).as_deref(),
            Some("SPONSOR_PATH_UNAVAILABLE")
        );
        assert!(wrapped.contains("no impl"));
        assert!(!wrapped.contains("BUNDLER_CONFIG"));
    }

    fn war_game_payload(ta: &str, game_squad_id: B256, status: &str) -> String {
        json!({
            "v": 1,
            "status": status,
            "gameSquadId": format!("{game_squad_id:#x}"),
            "safe": "0x1111111111111111111111111111111111111111",
            "quartermaster": "0x2222222222222222222222222222222222222222",
            "mutinyModule": "0x3333333333333333333333333333333333333333",
            "treasuryAuthority": ta,
            "squadAdminProxy": "0x4444444444444444444444444444444444444444",
            "sponsor": "0x5555555555555555555555555555555555555555",
            "round": "1",
        })
        .to_string()
    }

    #[test]
    fn war_game_userop_encodes_game_squad_id_not_parent_keccak() {
        let parent = "parent-1";
        let game_squad_id =
            b256!("0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
        let ta = address!("0x5412b91D05101D3BD802E4E8D4c576f0e525AeDa");
        let payload = war_game_payload(&format!("{ta:#x}"), game_squad_id, "active");
        let resolved = resolve_sponsored_squad_id(parent, ta, Some(&payload));
        assert_eq!(resolved, game_squad_id);
        assert_ne!(resolved, squad_id_from_parent_id(parent));
        let encoded = encode_paymaster_and_data(
            address!("0x78197483Ac3180361cDb1F59Dd702Ea8ca34AC3A"),
            resolved,
            address!("0x2222222222222222222222222222222222222222"),
            address!("0x3333333333333333333333333333333333333333"),
            500_000,
            50_000,
        );
        let parent_encoded = encode_paymaster_and_data(
            address!("0x78197483Ac3180361cDb1F59Dd702Ea8ca34AC3A"),
            squad_id_from_parent_id(parent),
            address!("0x2222222222222222222222222222222222222222"),
            address!("0x3333333333333333333333333333333333333333"),
            500_000,
            50_000,
        );
        assert_ne!(encoded, parent_encoded);
        assert_eq!(
            &encoded[paymaster_data_offset() + 32..paymaster_data_offset() + 64],
            game_squad_id.as_slice()
        );
    }

    #[test]
    fn production_module_write_keeps_parent_keccak_when_war_game_exists() {
        let parent = "parent-1";
        let game_squad_id =
            b256!("0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
        let production_ta = address!("0x9999999999999999999999999999999999999999");
        let payload = war_game_payload(
            "0x5412b91D05101D3BD802E4E8D4c576f0e525AeDa",
            game_squad_id,
            "active",
        );
        let resolved = resolve_sponsored_squad_id(parent, production_ta, Some(&payload));
        assert_eq!(resolved, squad_id_from_parent_id(parent));
    }

    #[test]
    fn retired_war_game_payload_does_not_route_userops() {
        let parent = "parent-1";
        let game_squad_id =
            b256!("0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
        let ta = address!("0x5412b91D05101D3BD802E4E8D4c576f0e525AeDa");
        let payload = war_game_payload(&format!("{ta:#x}"), game_squad_id, "retired");
        assert!(parse_war_game_userop_context(&payload).is_none());
        let resolved = resolve_sponsored_squad_id(parent, ta, Some(&payload));
        assert_eq!(resolved, squad_id_from_parent_id(parent));
    }

    struct EnvVarGuard(&'static str, Option<std::ffi::OsString>);
    impl Drop for EnvVarGuard {
        fn drop(&mut self) {
            match &self.1 {
                Some(v) => std::env::set_var(self.0, v),
                None => std::env::remove_var(self.0),
            }
        }
    }

    static ENV_TEST_MUTEX: std::sync::Mutex<()> = std::sync::Mutex::new(());

    #[test]
    fn bundler_rpc_url_override_wins_over_pimlico() {
        let _lock = ENV_TEST_MUTEX.lock();
        let prev_b = std::env::var_os("BUNDLER_RPC_URL");
        let prev_p = std::env::var_os("PIMLICO_API_KEY");
        let _gb = EnvVarGuard("BUNDLER_RPC_URL", prev_b);
        let _gp = EnvVarGuard("PIMLICO_API_KEY", prev_p);
        std::env::set_var("BUNDLER_RPC_URL", "https://bundler.example/v2/explicit");
        std::env::set_var("PIMLICO_API_KEY", "test-pimlico-key");
        assert_eq!(
            bundler_rpc_url("sepolia").unwrap().as_deref(),
            Some("https://bundler.example/v2/explicit")
        );
        assert_eq!(
            explicit_bundler_rpc_url().unwrap().as_deref(),
            Some("https://bundler.example/v2/explicit")
        );
    }

    #[test]
    fn bundler_rpc_url_rejects_non_https_override() {
        let _lock = ENV_TEST_MUTEX.lock();
        let prev_b = std::env::var_os("BUNDLER_RPC_URL");
        let prev_p = std::env::var_os("PIMLICO_API_KEY");
        let _gb = EnvVarGuard("BUNDLER_RPC_URL", prev_b);
        let _gp = EnvVarGuard("PIMLICO_API_KEY", prev_p);
        std::env::set_var("BUNDLER_RPC_URL", "http://bundler.example/rpc");
        std::env::set_var("PIMLICO_API_KEY", "test-pimlico-key");
        let err = bundler_rpc_url("sepolia").unwrap_err();
        assert!(err.contains("BUNDLER_CONFIG"));
        assert!(!err.contains("http://bundler.example"));
        assert!(explicit_bundler_rpc_url().is_err());
    }

    #[test]
    fn bundler_rpc_url_rejects_alchemy_override() {
        let _lock = ENV_TEST_MUTEX.lock();
        let prev_b = std::env::var_os("BUNDLER_RPC_URL");
        let prev_p = std::env::var_os("PIMLICO_API_KEY");
        let _gb = EnvVarGuard("BUNDLER_RPC_URL", prev_b);
        let _gp = EnvVarGuard("PIMLICO_API_KEY", prev_p);
        std::env::set_var(
            "BUNDLER_RPC_URL",
            "https://eth-sepolia.g.alchemy.com/v2/test-key",
        );
        std::env::set_var("PIMLICO_API_KEY", "test-pimlico-key");
        let err = bundler_rpc_url("sepolia").unwrap_err();
        assert!(err.contains("BUNDLER_CONFIG"));
        assert!(!err.contains("eth-sepolia"));
        assert!(!err.contains("test-key"));
        assert!(explicit_bundler_rpc_url().is_err());
        assert_eq!(bundler_status_source("sepolia"), "blocked_alchemy_override");
        assert!(host_is_alchemy(
            "https://eth-sepolia.g.alchemy.com/v2/test-key"
        ));
        assert!(!host_is_alchemy(
            "https://api.pimlico.io/v2/11155111/rpc?apikey=x"
        ));
    }

    #[test]
    fn bundler_status_pimlico_when_key_set() {
        let _lock = ENV_TEST_MUTEX.lock();
        let prev_b = std::env::var_os("BUNDLER_RPC_URL");
        let prev_p = std::env::var_os("PIMLICO_API_KEY");
        let _gb = EnvVarGuard("BUNDLER_RPC_URL", prev_b);
        let _gp = EnvVarGuard("PIMLICO_API_KEY", prev_p);
        std::env::remove_var("BUNDLER_RPC_URL");
        std::env::set_var("PIMLICO_API_KEY", "test-pimlico-key");
        assert_eq!(bundler_status_source("sepolia"), "pimlico");
    }

    #[test]
    fn bundler_rpc_url_uses_pimlico_when_override_unset() {
        let _lock = ENV_TEST_MUTEX.lock();
        let prev_b = std::env::var_os("BUNDLER_RPC_URL");
        let prev_p = std::env::var_os("PIMLICO_API_KEY");
        let prev_a = std::env::var_os("ALCHEMY_RPC_KEY");
        let _gb = EnvVarGuard("BUNDLER_RPC_URL", prev_b);
        let _gp = EnvVarGuard("PIMLICO_API_KEY", prev_p);
        let _ga = EnvVarGuard("ALCHEMY_RPC_KEY", prev_a);
        std::env::remove_var("BUNDLER_RPC_URL");
        std::env::set_var("PIMLICO_API_KEY", "test-pimlico-key");
        std::env::set_var("ALCHEMY_RPC_KEY", "alchemy-key");
        assert_eq!(
            bundler_rpc_url("sepolia").unwrap().as_deref(),
            Some("https://api.pimlico.io/v2/11155111/rpc?apikey=test-pimlico-key")
        );
    }

    #[test]
    fn bundler_rpc_url_none_without_pimlico_or_override() {
        let _lock = ENV_TEST_MUTEX.lock();
        let prev_b = std::env::var_os("BUNDLER_RPC_URL");
        let prev_p = std::env::var_os("PIMLICO_API_KEY");
        let prev_a = std::env::var_os("ALCHEMY_RPC_KEY");
        let _gb = EnvVarGuard("BUNDLER_RPC_URL", prev_b);
        let _gp = EnvVarGuard("PIMLICO_API_KEY", prev_p);
        let _ga = EnvVarGuard("ALCHEMY_RPC_KEY", prev_a);
        std::env::remove_var("BUNDLER_RPC_URL");
        std::env::remove_var("PIMLICO_API_KEY");
        std::env::set_var("ALCHEMY_RPC_KEY", "alchemy-key");
        assert!(bundler_rpc_url("sepolia").unwrap().is_none());
    }

    #[test]
    fn pimlico_url_uses_sepolia_chain_id() {
        let _lock = ENV_TEST_MUTEX.lock();
        let prev = std::env::var_os("PIMLICO_API_KEY");
        let _g = EnvVarGuard("PIMLICO_API_KEY", prev);
        std::env::set_var("PIMLICO_API_KEY", "test-pimlico-key");
        assert_eq!(pimlico_chain_id_for_network("sepolia"), Some(11155111));
        assert_eq!(pimlico_chain_id_for_network("local"), Some(11155111));
        assert_eq!(pimlico_chain_id_for_network("mainnet"), None);
        assert_eq!(
            pimlico_bundler_rpc_url("sepolia").as_deref(),
            Some("https://api.pimlico.io/v2/11155111/rpc?apikey=test-pimlico-key")
        );
        assert!(pimlico_bundler_rpc_url("mainnet").is_none());
    }

    #[test]
    fn pimlico_url_none_without_key() {
        let _lock = ENV_TEST_MUTEX.lock();
        let prev = std::env::var_os("PIMLICO_API_KEY");
        let _g = EnvVarGuard("PIMLICO_API_KEY", prev);
        std::env::remove_var("PIMLICO_API_KEY");
        assert!(pimlico_bundler_rpc_url("sepolia").is_none());
    }

    #[test]
    fn stored_pimlico_key_wins_over_env() {
        let _lock = ENV_TEST_MUTEX.lock();
        let prev_b = std::env::var_os("BUNDLER_RPC_URL");
        let prev_p = std::env::var_os("PIMLICO_API_KEY");
        let _gb = EnvVarGuard("BUNDLER_RPC_URL", prev_b);
        let _gp = EnvVarGuard("PIMLICO_API_KEY", prev_p);
        std::env::remove_var("BUNDLER_RPC_URL");
        std::env::set_var("PIMLICO_API_KEY", "env-pimlico-key");
        assert_eq!(
            bundler_rpc_url_with_stored("sepolia", Some("stored-pimlico-key"))
                .unwrap()
                .as_deref(),
            Some("https://api.pimlico.io/v2/11155111/rpc?apikey=stored-pimlico-key")
        );
        assert_eq!(
            bundler_status_source_with_stored("sepolia", Some("stored-pimlico-key")),
            "pimlico"
        );
    }

    #[test]
    fn clear_stored_pimlico_key_falls_back_to_env() {
        let _lock = ENV_TEST_MUTEX.lock();
        let prev_b = std::env::var_os("BUNDLER_RPC_URL");
        let prev_p = std::env::var_os("PIMLICO_API_KEY");
        let _gb = EnvVarGuard("BUNDLER_RPC_URL", prev_b);
        let _gp = EnvVarGuard("PIMLICO_API_KEY", prev_p);
        std::env::remove_var("BUNDLER_RPC_URL");
        std::env::set_var("PIMLICO_API_KEY", "env-pimlico-key");
        assert_eq!(
            bundler_rpc_url_with_stored("sepolia", None)
                .unwrap()
                .as_deref(),
            Some("https://api.pimlico.io/v2/11155111/rpc?apikey=env-pimlico-key")
        );
    }

    #[test]
    fn validate_pimlico_api_key_rejects_url() {
        let err = validate_pimlico_api_key("https://api.pimlico.io/v2/11155111/rpc?apikey=x")
            .unwrap_err();
        assert!(err.contains("BUNDLER_CONFIG"));
        assert!(!err.contains("apikey=x"));
        assert!(validate_pimlico_api_key("https://eth-sepolia.g.alchemy.com/v2/test-key").is_err());
        assert!(validate_pimlico_api_key("").is_err());
        assert!(validate_pimlico_api_key("   ").is_err());
        assert_eq!(
            validate_pimlico_api_key("  pim_test_key  ").unwrap(),
            "pim_test_key"
        );
    }

    #[test]
    fn alchemy_bundler_override_still_blocked_with_stored_key() {
        let _lock = ENV_TEST_MUTEX.lock();
        let prev_b = std::env::var_os("BUNDLER_RPC_URL");
        let prev_p = std::env::var_os("PIMLICO_API_KEY");
        let _gb = EnvVarGuard("BUNDLER_RPC_URL", prev_b);
        let _gp = EnvVarGuard("PIMLICO_API_KEY", prev_p);
        std::env::set_var(
            "BUNDLER_RPC_URL",
            "https://eth-sepolia.g.alchemy.com/v2/test-key",
        );
        std::env::remove_var("PIMLICO_API_KEY");
        let err = bundler_rpc_url_with_stored("sepolia", Some("stored-pimlico-key")).unwrap_err();
        assert!(err.contains("BUNDLER_CONFIG"));
        assert!(!err.contains("eth-sepolia"));
        assert_eq!(
            bundler_status_source_with_stored("sepolia", Some("stored-pimlico-key")),
            "blocked_alchemy_override"
        );
        assert_eq!(bundler_key_source(Some("stored-pimlico-key")), "override");
    }

    #[test]
    fn bundler_key_source_stored_env_none() {
        let _lock = ENV_TEST_MUTEX.lock();
        let prev_b = std::env::var_os("BUNDLER_RPC_URL");
        let prev_p = std::env::var_os("PIMLICO_API_KEY");
        let _gb = EnvVarGuard("BUNDLER_RPC_URL", prev_b);
        let _gp = EnvVarGuard("PIMLICO_API_KEY", prev_p);
        std::env::remove_var("BUNDLER_RPC_URL");
        std::env::set_var("PIMLICO_API_KEY", "env-pimlico-key");
        assert_eq!(bundler_key_source(Some("stored-pimlico-key")), "stored");
        assert_eq!(bundler_key_source(None), "env");
        std::env::remove_var("PIMLICO_API_KEY");
        assert_eq!(bundler_key_source(None), "none");
        assert_eq!(
            bundler_status_source_with_stored("sepolia", Some("stored")),
            "pimlico"
        );
    }

    #[test]
    fn stored_key_last4_omits_short_and_never_full_key() {
        assert_eq!(stored_key_last4("pim_abcd1234").as_deref(), Some("1234"));
        assert_eq!(stored_key_last4("  abcd  ").as_deref(), Some("abcd"));
        assert_eq!(stored_key_last4("abc"), None);
        assert_eq!(stored_key_last4(""), None);
        let full = "pim_abcd1234";
        let last4 = stored_key_last4(full).unwrap();
        assert_ne!(last4, full);
        assert_eq!(last4.len(), 4);
        assert!(full.ends_with(&last4));
    }

    #[test]
    fn classify_pimlico_probe_invalid_vs_unreachable_vs_ok() {
        assert_eq!(
            classify_pimlico_probe(401, r#"{"error":"Unauthorized"}"#),
            PimlicoKeyTestResult::InvalidKey
        );
        assert_eq!(
            classify_pimlico_probe(403, "forbidden"),
            PimlicoKeyTestResult::InvalidKey
        );
        let leaky = r#"{"error":{"message":"Unauthorized https://api.pimlico.io/v2/11155111/rpc?apikey=secret"}}"#;
        assert_eq!(
            classify_pimlico_probe(200, leaky),
            PimlicoKeyTestResult::InvalidKey
        );
        assert_eq!(
            classify_pimlico_probe(500, "oops"),
            PimlicoKeyTestResult::Unreachable
        );
        assert_eq!(
            classify_pimlico_probe(429, "slow"),
            PimlicoKeyTestResult::Unreachable
        );
        assert_eq!(
            classify_pimlico_probe(200, "not-json"),
            PimlicoKeyTestResult::Unreachable
        );
        let ok = json!({
            "jsonrpc": "2.0",
            "id": 1,
            "result": {
                "standard": {
                    "maxFeePerGas": "0x28fa6ae00",
                    "maxPriorityFeePerGas": "0x3b9aca00"
                }
            }
        })
        .to_string();
        assert_eq!(classify_pimlico_probe(200, &ok), PimlicoKeyTestResult::Ok);
    }

    #[test]
    fn pimlico_save_gate_rejects_invalid_and_unreachable_unless_save_anyway() {
        let invalid = pimlico_save_gate(PimlicoKeyTestResult::InvalidKey, false).unwrap_err();
        assert!(invalid.contains("PIMLICO_INVALID_KEY"));
        assert!(!invalid.contains("apikey="));
        assert!(!invalid.contains("secret"));
        assert!(pimlico_save_gate(PimlicoKeyTestResult::InvalidKey, true).is_err());

        let unreachable = pimlico_save_gate(PimlicoKeyTestResult::Unreachable, false).unwrap_err();
        assert!(unreachable.contains("PIMLICO_UNREACHABLE"));
        assert!(!unreachable.contains("apikey="));
        assert!(pimlico_save_gate(PimlicoKeyTestResult::Unreachable, true).is_ok());
        assert!(pimlico_save_gate(PimlicoKeyTestResult::Ok, false).is_ok());
    }

    #[test]
    fn candidate_key_format_maps_to_invalid_without_http() {
        assert_eq!(
            candidate_key_test_result("https://api.pimlico.io/v2/11155111/rpc?apikey=secret"),
            Some(PimlicoKeyTestResult::InvalidKey)
        );
        assert_eq!(
            candidate_key_test_result(""),
            Some(PimlicoKeyTestResult::InvalidKey)
        );
        assert_eq!(candidate_key_test_result("pim_ok_key"), None);
        let url = pimlico_sepolia_rpc_url("secret-key-value");
        let redacted = crate::evm::wallet_security::redact_urls_in_text(&url);
        assert!(!redacted.contains("secret-key-value"));
        assert!(!redacted.contains("apikey=secret-key-value"));
    }

    #[test]
    fn pimlico_probe_classifier_never_echoes_key_material() {
        let body =
            r#"{"error":{"code":-32000,"message":"invalid api key apikey=secret-key-value"}}"#;
        let result = classify_pimlico_probe(200, body);
        assert_eq!(result, PimlicoKeyTestResult::InvalidKey);
        assert_eq!(result.as_str(), "invalid_key");
        let err = pimlico_save_gate(result, false).unwrap_err();
        assert!(!err.contains("secret-key-value"));
        assert!(!err.contains("apikey="));
    }

    struct ProbeOverrideGuard;
    impl Drop for ProbeOverrideGuard {
        fn drop(&mut self) {
            PIMLICO_PROBE_OVERRIDE.with(|c| c.set(None));
        }
    }

    #[tokio::test]
    async fn probe_override_skips_network_and_blocks_save() {
        PIMLICO_PROBE_OVERRIDE.with(|c| c.set(Some(PimlicoKeyTestResult::InvalidKey)));
        let _g = ProbeOverrideGuard;
        let result = probe_candidate_pimlico_key("pim_test_key").await;
        assert_eq!(result, PimlicoKeyTestResult::InvalidKey);
        let err = pimlico_save_gate(result, false).unwrap_err();
        assert!(err.contains("PIMLICO_INVALID_KEY"));
        assert!(!err.contains("pim_test_key"));

        PIMLICO_PROBE_OVERRIDE.with(|c| c.set(Some(PimlicoKeyTestResult::Unreachable)));
        let unreachable = probe_candidate_pimlico_key("pim_test_key").await;
        assert_eq!(unreachable, PimlicoKeyTestResult::Unreachable);
        assert!(pimlico_save_gate(unreachable, false).is_err());
        assert!(pimlico_save_gate(unreachable, true).is_ok());
    }

    #[test]
    fn pimlico_enc_v1_round_trip_hides_plaintext() {
        let session = [7u8; 32];
        let key = "pim_abcd1234";
        let stored = encrypt_pimlico_plaintext_with_session(key, &session);
        assert!(pimlico_stored_is_enc_v1(&stored));
        assert!(stored.starts_with("enc:v1:"));
        assert!(!stored.contains(key));
        assert_eq!(
            decrypt_pimlico_stored_value(&stored, &session).as_deref(),
            Some(key)
        );
        let last4 = stored_key_last4(key).unwrap();
        assert_eq!(last4, "1234");
        assert_ne!(stored_key_last4(&stored).as_deref(), Some(last4.as_str()));
    }

    #[test]
    fn pimlico_enc_wrong_key_or_seed_ciphertext_does_not_decrypt() {
        let session = [3u8; 32];
        let other = [4u8; 32];
        let key = "pim_secret_key";
        let stored = encrypt_pimlico_plaintext_with_session(key, &session);
        assert!(decrypt_pimlico_stored_value(&stored, &other).is_none());
        assert!(decrypt_pimlico_stored_value(key, &session).is_none());
        let seed_hex = crate::crypto::encrypt_with_key("nsec1secret", &session);
        let swapped = format!("enc:v1:{seed_hex}");
        assert!(decrypt_pimlico_stored_value(&swapped, &session).is_none());
        assert!(!format!("{:?}", decrypt_pimlico_stored_value(&stored, &other)).contains(key));
    }

    #[test]
    fn pimlico_plaintext_blob_migrates_in_sqlite() {
        let session = [9u8; 32];
        let key = "pim_abcd1234";
        let conn = rusqlite::Connection::open_in_memory().expect("db");
        conn.execute(
            "CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)",
            rusqlite::params![PIMLICO_API_KEY_SETTING, key],
        )
        .unwrap();
        let blob: String = conn
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                rusqlite::params![PIMLICO_API_KEY_SETTING],
                |row| row.get(0),
            )
            .unwrap();
        let plaintext = plaintext_pimlico_key(&blob).expect("plaintext");
        let wrapped = encrypt_pimlico_plaintext_with_session(&plaintext, &session);
        conn.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)",
            rusqlite::params![PIMLICO_API_KEY_SETTING, wrapped],
        )
        .unwrap();
        let stored: String = conn
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                rusqlite::params![PIMLICO_API_KEY_SETTING],
                |row| row.get(0),
            )
            .unwrap();
        assert!(pimlico_stored_is_enc_v1(&stored));
        assert!(!stored.contains(key));
        assert_eq!(
            decrypt_pimlico_stored_value(&stored, &session).as_deref(),
            Some(key)
        );
    }

    #[test]
    fn encrypt_pimlico_api_key_requires_session() {
        let _lock = crate::session::test_support::GLOBAL_STATE_LOCK.lock();
        crate::clear_encryption_key();
        let err = encrypt_pimlico_api_key("pim_abcd1234").unwrap_err();
        assert!(err.contains("Unlock the app to save a Pimlico API key."));
        assert!(err.contains("BUNDLER_CONFIG"));
        assert!(!err.contains("pim_abcd1234"));
        assert!(!err.contains("apikey="));
    }
}
