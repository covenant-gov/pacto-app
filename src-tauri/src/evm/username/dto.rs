//! Username NFT command DTOs.

use serde::Serialize;

use crate::db::UsernameClaimRow;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsernameRecordDto {
    pub name: String,
    pub evm_address: String,
    pub pending_address: String,
    pub token_id: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsernameEligibleMemberDto {
    pub npub_hash: String,
    pub token_id: String,
}

/// Deploy-UI probe: shared paymaster EP deposit + global pool vs factory placeholder maxCost.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GlobalSponsorFactorySolvencyDto {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsernameClaimResult {
    pub network: String,
    pub chain_id: u64,
    pub path: String,
    pub username: String,
    pub npub_hash: String,
    pub token_id: String,
    pub link_event_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tx_hash: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub user_op_hash: Option<String>,
    pub evm_address: String,
    pub policy_version: u64,
}

/// One refresh of the local claim row plus the Sepolia username NFT record.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsernameAccountStateDto {
    pub cached: Option<UsernameClaimRow>,
    /// `None` when this pass could not read the chain. Callers keep the previous record.
    pub record: Option<UsernameRecordDto>,
    pub pending_transfer: bool,
    pub chain_error: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsernameTransferResult {
    pub network: String,
    pub chain_id: u64,
    pub path: String,
    pub npub_hash: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tx_hash: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub user_op_hash: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub token_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pending_address: Option<String>,
}
