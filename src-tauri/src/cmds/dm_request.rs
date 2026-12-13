use serde::Deserialize;
use std::collections::HashSet;
use tauri::{AppHandle, Runtime};

use crate::cmds::chat::drop_dm_chat_from_state;
use crate::db;
use crate::dm_request::DmMessagePolicy;
use futures_util::StreamExt;
use nostr_sdk::prelude::*;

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

const POLICY_SKIP_REPLAY_BATCH: usize = 20;

#[tauri::command]
pub async fn set_dm_message_policy<R: Runtime>(
    handle: AppHandle<R>,
    policy: String,
) -> Result<(), String> {
    let parsed = DmMessagePolicy::parse_strict(&policy)?;
    db::set_dm_message_policy(&handle, parsed)?;
    let ids = db::take_policy_skipped_giftwraps(&handle)?;
    if ids.is_empty() {
        return Ok(());
    }
    {
        let mut cache = crate::WRAPPER_ID_CACHE.lock().await;
        for id in &ids {
            cache.remove(id);
        }
    }
    let missing = replay_policy_skipped_giftwraps(&ids).await;
    if !missing.is_empty() {
        db::restore_policy_skipped_giftwraps(&handle, &missing)?;
        let mut cache = crate::WRAPPER_ID_CACHE.lock().await;
        for id in missing {
            cache.insert(id);
        }
    }
    Ok(())
}

/// Refetch skipped gift wraps by id. Returns ids the relays did not return.
async fn replay_policy_skipped_giftwraps(ids: &[String]) -> Vec<String> {
    let Ok(client) = crate::get_nostr_client() else {
        return ids.to_vec();
    };
    let mut missing = Vec::new();
    for chunk in ids.chunks(POLICY_SKIP_REPLAY_BATCH) {
        let mut parsed: Vec<(String, EventId)> = Vec::new();
        for id in chunk {
            match EventId::from_hex(id) {
                Ok(event_id) => parsed.push((id.clone(), event_id)),
                Err(e) => eprintln!("[DM] dropping malformed policy-skipped wrapper id: {e}"),
            }
        }
        if parsed.is_empty() {
            continue;
        }
        let filter = Filter::new()
            .ids(parsed.iter().map(|(_, event_id)| *event_id))
            .kind(Kind::GiftWrap);
        let mut found = HashSet::new();
        match client
            .stream_events_from(
                crate::trusted_relays::trusted_relays().to_vec(),
                filter,
                std::time::Duration::from_secs(12),
            )
            .await
        {
            Ok(mut stream) => {
                while let Some(event) = stream.next().await {
                    found.insert(event.id.to_hex());
                    let _ = crate::handle_event_guarded(event, false).await;
                }
            }
            Err(e) => {
                eprintln!("[DM] policy-skipped gift wrap refetch failed: {e}");
                missing.extend(parsed.into_iter().map(|(id, _)| id));
                continue;
            }
        }
        for (id, _) in parsed {
            if !found.contains(&id) {
                missing.push(id);
            }
        }
    }
    missing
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
