use serde::Deserialize;
use tauri::{AppHandle, Runtime};

use crate::cmds::chat::drop_dm_chat_from_state;
use crate::db;
use crate::dm_request::DmMessagePolicy;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DmRequestTierWrite {
    pub peer_npub: String,
    pub tier: String,
    pub verified_username: bool,
}

#[tauri::command]
pub fn get_dm_message_policy<R: Runtime>(handle: AppHandle<R>) -> Result<String, String> {
    Ok(db::get_dm_message_policy(&handle)?.as_str().to_string())
}

#[tauri::command]
pub fn set_dm_message_policy<R: Runtime>(
    handle: AppHandle<R>,
    policy: String,
) -> Result<(), String> {
    let parsed = DmMessagePolicy::parse_strict(&policy)?;
    db::set_dm_message_policy(&handle, parsed)
}

#[tauri::command]
pub async fn list_dm_request_classify_inputs<R: Runtime>(
    handle: AppHandle<R>,
) -> Result<Vec<db::DmRequestClassifyInput>, String> {
    db::list_dm_request_classify_inputs(&handle).await
}

#[tauri::command]
pub fn set_dm_request_tiers<R: Runtime>(
    handle: AppHandle<R>,
    rows: Vec<DmRequestTierWrite>,
) -> Result<(), String> {
    let mapped: Vec<(String, String, bool)> = rows
        .into_iter()
        .map(|r| (r.peer_npub, r.tier, r.verified_username))
        .collect();
    db::set_dm_request_tiers(&handle, &mapped)
}

#[tauri::command]
pub fn accept_dm_request<R: Runtime>(
    handle: AppHandle<R>,
    npubs: Vec<String>,
) -> Result<(), String> {
    db::accept_dm_requests(&handle, &npubs)?;
    let refresh = handle.clone();
    tauri::async_runtime::spawn(async move {
        for npub in npubs {
            if let Err(e) = db::recompute_dm_row_preview(&refresh, &npub).await {
                eprintln!("[DM] row preview accept: {}", e);
            }
        }
    });
    Ok(())
}

#[tauri::command]
pub async fn purge_stale_spam_dm_requests<R: Runtime>(
    handle: AppHandle<R>,
) -> Result<Vec<String>, String> {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let npubs = db::stale_spam_request_npubs(&handle, now)?;
    let mut deleted = Vec::new();
    for npub in npubs {
        db::upsert_dm_deletion_cutoff(&handle, &npub, now).await?;
        match db::delete_chat(handle.clone(), &npub).await {
            Ok(()) => {}
            Err(e) if e.starts_with("Chat not found:") => {}
            Err(e) => return Err(e),
        }
        drop_dm_chat_from_state(npub.clone());
        deleted.push(npub);
    }
    Ok(deleted)
}
