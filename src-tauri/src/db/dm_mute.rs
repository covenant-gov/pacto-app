use serde::Serialize;
use tauri::{AppHandle, Runtime};

/// True when a mute row is still active at `now_secs`.
/// `muted_until = None` means until unmute.
pub fn mute_is_active(muted_until: Option<i64>, now_secs: i64) -> bool {
    match muted_until {
        None => true,
        Some(until) => until > now_secs,
    }
}

pub fn parse_dm_mute_duration(value: &str) -> Result<&'static str, String> {
    match value {
        "1h" => Ok("1h"),
        "8h" => Ok("8h"),
        "1w" => Ok("1w"),
        "forever" => Ok("forever"),
        _ => Err(format!("invalid dm mute duration: {value}")),
    }
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DmChatMuteRow {
    pub chat_id: String,
    /// Unix seconds, or null for until-unmute.
    pub muted_until: Option<i64>,
    /// Chosen menu duration. Null on rows written before duration was stored.
    pub duration: Option<String>,
}

pub fn set_dm_chat_mute_conn(
    conn: &rusqlite::Connection,
    chat_id: &str,
    muted_until: Option<i64>,
    duration: &str,
) -> Result<(), String> {
    let id = chat_id.trim();
    if id.is_empty() {
        return Err("chat_id required".to_string());
    }
    let duration = parse_dm_mute_duration(duration)?;
    conn.execute(
        "INSERT INTO dm_chat_mutes (chat_id, muted_until, duration) VALUES (?1, ?2, ?3)
         ON CONFLICT(chat_id) DO UPDATE SET
           muted_until = excluded.muted_until,
           duration = excluded.duration",
        rusqlite::params![id, muted_until, duration],
    )
    .map_err(|e| format!("Failed to upsert dm_chat_mutes: {e}"))?;
    Ok(())
}

pub fn clear_dm_chat_mute_conn(conn: &rusqlite::Connection, chat_id: &str) -> Result<(), String> {
    conn.execute(
        "DELETE FROM dm_chat_mutes WHERE chat_id = ?1",
        rusqlite::params![chat_id.trim()],
    )
    .map_err(|e| format!("Failed to clear dm_chat_mutes: {e}"))?;
    Ok(())
}

pub fn get_dm_chat_mute_conn(
    conn: &rusqlite::Connection,
    chat_id: &str,
) -> Result<Option<Option<i64>>, String> {
    let mut stmt = conn
        .prepare("SELECT muted_until FROM dm_chat_mutes WHERE chat_id = ?1")
        .map_err(|e| format!("Failed to prepare dm_chat_mutes read: {e}"))?;
    let mut rows = stmt
        .query(rusqlite::params![chat_id.trim()])
        .map_err(|e| format!("Failed to query dm_chat_mutes: {e}"))?;
    match rows
        .next()
        .map_err(|e| format!("Failed to read dm_chat_mutes: {e}"))?
    {
        Some(row) => {
            Ok(Some(row.get::<_, Option<i64>>(0).map_err(|e| {
                format!("Failed to decode muted_until: {e}")
            })?))
        }
        None => Ok(None),
    }
}

pub fn list_dm_chat_mutes_conn(conn: &rusqlite::Connection) -> Result<Vec<DmChatMuteRow>, String> {
    let mut stmt = conn
        .prepare("SELECT chat_id, muted_until, duration FROM dm_chat_mutes")
        .map_err(|e| format!("Failed to list dm_chat_mutes: {e}"))?;
    let rows = stmt
        .query_map([], |row| {
            Ok(DmChatMuteRow {
                chat_id: row.get(0)?,
                muted_until: row.get(1)?,
                duration: row.get(2)?,
            })
        })
        .map_err(|e| format!("Failed to query dm_chat_mutes: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to collect dm_chat_mutes: {e}"))
}

pub fn chat_mute_active_conn(
    conn: &rusqlite::Connection,
    chat_id: &str,
    now_secs: i64,
) -> Result<bool, String> {
    match get_dm_chat_mute_conn(conn, chat_id)? {
        None => Ok(false),
        Some(until) => {
            if mute_is_active(until, now_secs) {
                Ok(true)
            } else {
                clear_dm_chat_mute_conn(conn, chat_id)?;
                Ok(false)
            }
        }
    }
}

pub fn set_dm_chat_mute<R: Runtime>(
    handle: &AppHandle<R>,
    chat_id: &str,
    muted_until: Option<i64>,
    duration: &str,
) -> Result<(), String> {
    let conn = crate::account_manager::get_db_connection(handle)?;
    let result = set_dm_chat_mute_conn(&conn, chat_id, muted_until, duration);
    crate::account_manager::return_db_connection(conn);
    result
}

pub fn clear_dm_chat_mute<R: Runtime>(handle: &AppHandle<R>, chat_id: &str) -> Result<(), String> {
    let conn = crate::account_manager::get_db_connection(handle)?;
    let result = clear_dm_chat_mute_conn(&conn, chat_id);
    crate::account_manager::return_db_connection(conn);
    result
}

pub fn list_dm_chat_mutes<R: Runtime>(handle: &AppHandle<R>) -> Result<Vec<DmChatMuteRow>, String> {
    let conn = crate::account_manager::get_db_connection(handle)?;
    let result = list_dm_chat_mutes_conn(&conn);
    crate::account_manager::return_db_connection(conn);
    result
}

pub fn chat_mute_active<R: Runtime>(handle: &AppHandle<R>, chat_id: &str, now_secs: i64) -> bool {
    let Ok(conn) = crate::account_manager::get_db_connection(handle) else {
        return false;
    };
    let active = chat_mute_active_conn(&conn, chat_id, now_secs).unwrap_or(false);
    crate::account_manager::return_db_connection(conn);
    active
}

#[cfg(test)]
mod tests {
    use super::*;

    fn in_memory_app_conn() -> rusqlite::Connection {
        let mut conn = rusqlite::Connection::open_in_memory().expect("in-memory db");
        crate::migrations::run_migrations(&mut conn).expect("migrations");
        conn
    }

    #[test]
    fn mute_is_active_forever_and_until() {
        assert!(mute_is_active(None, 100));
        assert!(mute_is_active(Some(200), 100));
        assert!(!mute_is_active(Some(100), 100));
        assert!(!mute_is_active(Some(50), 100));
    }

    #[test]
    fn set_clear_and_expiry() {
        let conn = in_memory_app_conn();
        let chat = "npub1mutepeerxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
        set_dm_chat_mute_conn(&conn, chat, Some(2_000), "1h").unwrap();
        assert!(chat_mute_active_conn(&conn, chat, 1_500).unwrap());
        assert!(!chat_mute_active_conn(&conn, chat, 2_500).unwrap());
        assert!(get_dm_chat_mute_conn(&conn, chat).unwrap().is_none());

        set_dm_chat_mute_conn(&conn, chat, None, "forever").unwrap();
        assert!(chat_mute_active_conn(&conn, chat, 9_999).unwrap());
        clear_dm_chat_mute_conn(&conn, chat).unwrap();
        assert!(!chat_mute_active_conn(&conn, chat, 9_999).unwrap());
    }

    #[test]
    fn stored_duration_is_independent_of_remaining_time() {
        let conn = in_memory_app_conn();
        let chat = "npub1mutepeerxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
        set_dm_chat_mute_conn(&conn, chat, Some(1_800), "1h").unwrap();
        let row = list_dm_chat_mutes_conn(&conn)
            .unwrap()
            .into_iter()
            .find(|row| row.chat_id == chat)
            .unwrap();
        assert_eq!(row.muted_until, Some(1_800));
        assert_eq!(row.duration.as_deref(), Some("1h"));
        assert!(set_dm_chat_mute_conn(&conn, chat, Some(1_800), "nope").is_err());
    }
}
