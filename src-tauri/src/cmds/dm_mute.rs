use serde::Serialize;
use tauri::{AppHandle, Runtime};

use crate::db;

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DmChatMuteDto {
    pub chat_id: String,
    pub muted_until: Option<i64>,
    pub duration: Option<String>,
}

#[tauri::command]
pub fn set_dm_chat_mute<R: Runtime>(
    handle: AppHandle<R>,
    chat_id: String,
    muted_until: Option<i64>,
    duration: String,
) -> Result<(), String> {
    db::set_dm_chat_mute(&handle, &chat_id, muted_until, &duration)
}

#[tauri::command]
pub fn clear_dm_chat_mute<R: Runtime>(handle: AppHandle<R>, chat_id: String) -> Result<(), String> {
    db::clear_dm_chat_mute(&handle, &chat_id)
}

#[tauri::command]
pub fn list_dm_chat_mutes<R: Runtime>(handle: AppHandle<R>) -> Result<Vec<DmChatMuteDto>, String> {
    Ok(db::list_dm_chat_mutes(&handle)?
        .into_iter()
        .map(|row| DmChatMuteDto {
            chat_id: row.chat_id,
            muted_until: row.muted_until,
            duration: row.duration,
        })
        .collect())
}
