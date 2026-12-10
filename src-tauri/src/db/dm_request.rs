use rusqlite::OptionalExtension;
use serde::Serialize;
use tauri::{AppHandle, Runtime};

use crate::crypto::internal_decrypt;
use crate::dm_request::{
    allow_incoming_dm, DmMessagePolicy, BURST_WINDOW_SECS, DM_MESSAGE_POLICY_KEY,
    SPAM_RETENTION_SECS,
};

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DmRequestMetaRow {
    pub peer_npub: String,
    pub first_seen_at: i64,
    pub tier: String,
    pub verified_username: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DmRequestClassifyInput {
    pub peer_npub: String,
    pub first_seen_at: i64,
    pub tier: String,
    pub first_inbound_text: String,
    pub inbound_in_burst_window: i64,
    pub no_profile: bool,
    pub shares_squad: bool,
    pub messaged_before: bool,
    pub verified_username: bool,
}

pub fn parse_block_reason(raw: Option<String>) -> Option<String> {
    match raw.as_deref().map(str::trim) {
        Some("blocked") => Some("blocked".to_string()),
        Some("reported") => Some("reported".to_string()),
        _ => None,
    }
}

pub fn get_dm_message_policy_conn(conn: &rusqlite::Connection) -> Result<DmMessagePolicy, String> {
    let value: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            rusqlite::params![DM_MESSAGE_POLICY_KEY],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| format!("Failed to read dm message policy: {e}"))?;
    Ok(DmMessagePolicy::from_setting(value.as_deref()))
}

pub fn set_dm_message_policy_conn(
    conn: &rusqlite::Connection,
    policy: DmMessagePolicy,
) -> Result<(), String> {
    conn.execute(
        "INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)",
        rusqlite::params![DM_MESSAGE_POLICY_KEY, policy.as_str()],
    )
    .map_err(|e| format!("Failed to write dm message policy: {e}"))?;
    Ok(())
}

pub fn dm_chat_exists_conn(conn: &rusqlite::Connection, peer_npub: &str) -> Result<bool, String> {
    let exists: i32 = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM chats WHERE chat_identifier = ?1 AND chat_type = 0)",
            rusqlite::params![peer_npub],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to check dm chat exists: {e}"))?;
    Ok(exists != 0)
}

pub fn peer_shares_squad_conn(
    conn: &rusqlite::Connection,
    me: &str,
    peer: &str,
) -> Result<bool, String> {
    if me.is_empty() || peer.is_empty() || me == peer {
        return Ok(false);
    }
    let mut stmt = conn
        .prepare("SELECT participants FROM chats WHERE chat_type = 1")
        .map_err(|e| format!("Failed to list mls chats: {e}"))?;
    let rows = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| format!("Failed to query mls participants: {e}"))?;
    for row in rows {
        let json = row.map_err(|e| format!("Failed to read mls participants: {e}"))?;
        let members: Vec<String> = serde_json::from_str(&json).unwrap_or_default();
        let has_me = members.iter().any(|n| n == me);
        let has_peer = members.iter().any(|n| n == peer);
        if has_me && has_peer {
            return Ok(true);
        }
    }
    Ok(false)
}

pub fn allow_incoming_dm_conn(
    conn: &rusqlite::Connection,
    me: &str,
    peer: &str,
) -> Result<bool, String> {
    let policy = get_dm_message_policy_conn(conn)?;
    let existing = dm_chat_exists_conn(conn, peer)?;
    let shares = if matches!(policy, DmMessagePolicy::Squads) {
        peer_shares_squad_conn(conn, me, peer)?
    } else {
        false
    };
    Ok(allow_incoming_dm(policy, shares, existing))
}

pub fn insert_dm_request_meta_conn(
    conn: &rusqlite::Connection,
    peer_npub: &str,
    first_seen_at: i64,
) -> Result<(), String> {
    conn.execute(
        "INSERT OR IGNORE INTO dm_request_meta (peer_npub, first_seen_at, tier, verified_username)
         VALUES (?1, ?2, 'unknown', 0)",
        rusqlite::params![peer_npub, first_seen_at],
    )
    .map_err(|e| format!("Failed to insert dm request meta: {e}"))?;
    Ok(())
}

pub fn delete_dm_accepted_request_conn(
    conn: &rusqlite::Connection,
    peer_npub: &str,
) -> Result<(), String> {
    conn.execute(
        "DELETE FROM dm_accepted_requests WHERE peer_npub = ?1",
        rusqlite::params![peer_npub],
    )
    .map_err(|e| format!("Failed to delete dm_accepted_requests: {e}"))?;
    Ok(())
}

pub fn delete_dm_request_meta_conn(
    conn: &rusqlite::Connection,
    peer_npub: &str,
) -> Result<(), String> {
    conn.execute(
        "DELETE FROM dm_request_meta WHERE peer_npub = ?1",
        rusqlite::params![peer_npub],
    )
    .map_err(|e| format!("Failed to delete dm request meta: {e}"))?;
    Ok(())
}

pub fn upsert_dm_accepted_request_conn(
    conn: &rusqlite::Connection,
    peer_npub: &str,
    accepted_at: i64,
) -> Result<(), String> {
    conn.execute(
        "INSERT INTO dm_accepted_requests (peer_npub, accepted_at) VALUES (?1, ?2)
         ON CONFLICT(peer_npub) DO UPDATE SET accepted_at = excluded.accepted_at",
        rusqlite::params![peer_npub, accepted_at],
    )
    .map_err(|e| format!("Failed to upsert dm_accepted_requests: {e}"))?;
    Ok(())
}

pub fn dm_request_accepted_conn(
    conn: &rusqlite::Connection,
    peer_npub: &str,
) -> Result<bool, String> {
    let exists: i32 = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM dm_accepted_requests WHERE peer_npub = ?1)",
            rusqlite::params![peer_npub],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to read dm_accepted_requests: {e}"))?;
    Ok(exists != 0)
}

pub fn accept_dm_requests_conn(
    conn: &rusqlite::Connection,
    npubs: &[String],
    accepted_at: i64,
) -> Result<(), String> {
    for raw in npubs {
        let npub = raw.trim();
        if npub.is_empty() {
            continue;
        }
        upsert_dm_accepted_request_conn(conn, npub, accepted_at)?;
        upsert_dm_messaged_before_conn(conn, npub, accepted_at)?;
        delete_dm_request_meta_conn(conn, npub)?;
    }
    Ok(())
}

pub fn upsert_dm_messaged_before_conn(
    conn: &rusqlite::Connection,
    peer_npub: &str,
    at: i64,
) -> Result<(), String> {
    conn.execute(
        "INSERT INTO dm_messaged_before (peer_npub, at) VALUES (?1, ?2)
         ON CONFLICT(peer_npub) DO NOTHING",
        rusqlite::params![peer_npub, at],
    )
    .map_err(|e| format!("Failed to upsert dm_messaged_before: {e}"))?;
    Ok(())
}

pub fn messaged_before_conn(conn: &rusqlite::Connection, peer_npub: &str) -> Result<bool, String> {
    let exists: i32 = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM dm_messaged_before WHERE peer_npub = ?1)",
            rusqlite::params![peer_npub],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to read dm_messaged_before: {e}"))?;
    Ok(exists != 0)
}

pub fn list_dm_request_meta_conn(
    conn: &rusqlite::Connection,
) -> Result<Vec<DmRequestMetaRow>, String> {
    let mut stmt = conn
        .prepare("SELECT peer_npub, first_seen_at, tier, verified_username FROM dm_request_meta")
        .map_err(|e| format!("Failed to list dm request meta: {e}"))?;
    let rows = stmt
        .query_map([], |row| {
            Ok(DmRequestMetaRow {
                peer_npub: row.get(0)?,
                first_seen_at: row.get(1)?,
                tier: row.get(2)?,
                verified_username: row.get::<_, i32>(3)? != 0,
            })
        })
        .map_err(|e| format!("Failed to query dm request meta: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to collect dm request meta: {e}"))
}

pub fn set_dm_request_tier_conn(
    conn: &rusqlite::Connection,
    peer_npub: &str,
    tier: &str,
    verified_username: bool,
) -> Result<(), String> {
    match tier {
        "known" | "unknown" | "spam" => {}
        _ => return Err(format!("invalid dm request tier: {tier}")),
    }
    conn.execute(
        "UPDATE dm_request_meta SET tier = ?2, verified_username = ?3 WHERE peer_npub = ?1",
        rusqlite::params![peer_npub, tier, verified_username as i32],
    )
    .map_err(|e| format!("Failed to update dm request tier: {e}"))?;
    Ok(())
}

fn profile_lacks_public_metadata_conn(
    conn: &rusqlite::Connection,
    peer_npub: &str,
) -> Result<bool, String> {
    let row: Option<(String, String, String)> = conn
        .query_row(
            "SELECT name, display_name, avatar FROM profiles WHERE npub = ?1",
            rusqlite::params![peer_npub],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()
        .map_err(|e| format!("Failed to read profile metadata: {e}"))?;
    Ok(match row {
        None => false,
        Some((name, display_name, avatar)) => {
            name.trim().is_empty() && display_name.trim().is_empty() && avatar.trim().is_empty()
        }
    })
}

fn first_inbound_content_conn(
    conn: &rusqlite::Connection,
    chat_int_id: i64,
) -> Result<Option<String>, String> {
    conn.query_row(
        "SELECT content FROM events
         WHERE chat_id = ?1 AND kind IN (14, 15) AND mine = 0
         ORDER BY created_at ASC, id ASC LIMIT 1",
        rusqlite::params![chat_int_id],
        |row| row.get::<_, String>(0),
    )
    .optional()
    .map_err(|e| format!("Failed to read first inbound dm: {e}"))
}

fn inbound_in_burst_window_conn(
    conn: &rusqlite::Connection,
    chat_int_id: i64,
    first_seen_at: i64,
) -> Result<i64, String> {
    let end = first_seen_at.saturating_add(BURST_WINDOW_SECS);
    conn.query_row(
        "SELECT COUNT(*) FROM events
         WHERE chat_id = ?1 AND kind IN (14, 15) AND mine = 0
           AND created_at >= ?2 AND created_at <= ?3",
        rusqlite::params![chat_int_id, first_seen_at, end],
        |row| row.get(0),
    )
    .map_err(|e| format!("Failed to count burst inbound: {e}"))
}

struct ClassifyRow {
    peer: String,
    first_seen_at: i64,
    tier: String,
    verified_username: bool,
    stored_content: Option<String>,
    inbound_in_burst_window: i64,
    no_profile: bool,
    shares_squad: bool,
    messaged_before: bool,
}

fn list_dm_request_classify_rows_conn(
    conn: &rusqlite::Connection,
    me: &str,
) -> Result<Vec<ClassifyRow>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT m.peer_npub, m.first_seen_at, m.tier, m.verified_username, c.id
             FROM dm_request_meta m
             INNER JOIN chats c ON c.chat_identifier = m.peer_npub AND c.chat_type = 0
             WHERE NOT EXISTS (
               SELECT 1 FROM events e
               WHERE e.chat_id = c.id AND e.kind IN (14, 15) AND e.mine = 1
             )",
        )
        .map_err(|e| format!("Failed to list request classify inputs: {e}"))?;
    let rows = stmt
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, i64>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, i32>(3)? != 0,
                row.get::<_, i64>(4)?,
            ))
        })
        .map_err(|e| format!("Failed to query request classify inputs: {e}"))?;

    let mut out = Vec::new();
    for row in rows {
        let (peer, first_seen_at, tier, verified_username, chat_int_id) =
            row.map_err(|e| format!("Failed to read request classify row: {e}"))?;
        out.push(ClassifyRow {
            stored_content: first_inbound_content_conn(conn, chat_int_id)?,
            inbound_in_burst_window: inbound_in_burst_window_conn(
                conn,
                chat_int_id,
                first_seen_at,
            )?,
            no_profile: profile_lacks_public_metadata_conn(conn, &peer)?,
            shares_squad: peer_shares_squad_conn(conn, me, &peer)?,
            messaged_before: messaged_before_conn(conn, &peer)?,
            peer,
            first_seen_at,
            tier,
            verified_username,
        });
    }
    Ok(out)
}

pub fn stale_spam_request_npubs_conn(
    conn: &rusqlite::Connection,
    now_secs: i64,
) -> Result<Vec<String>, String> {
    let cutoff = now_secs.saturating_sub(SPAM_RETENTION_SECS);
    let mut stmt = conn
        .prepare(
            "SELECT m.peer_npub
             FROM dm_request_meta m
             INNER JOIN chats c ON c.chat_identifier = m.peer_npub AND c.chat_type = 0
             WHERE m.tier = 'spam' AND m.first_seen_at <= ?1
               AND NOT EXISTS (
                 SELECT 1 FROM events e
                 WHERE e.chat_id = c.id AND e.kind IN (14, 15) AND e.mine = 1
               )",
        )
        .map_err(|e| format!("Failed to list stale spam requests: {e}"))?;
    let rows = stmt
        .query_map(rusqlite::params![cutoff], |row| row.get::<_, String>(0))
        .map_err(|e| format!("Failed to query stale spam requests: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to collect stale spam requests: {e}"))
}

pub fn get_dm_message_policy<R: Runtime>(handle: &AppHandle<R>) -> Result<DmMessagePolicy, String> {
    let conn = crate::account_manager::get_db_connection(handle)?;
    let result = get_dm_message_policy_conn(&conn);
    crate::account_manager::return_db_connection(conn);
    result
}

pub fn set_dm_message_policy<R: Runtime>(
    handle: &AppHandle<R>,
    policy: DmMessagePolicy,
) -> Result<(), String> {
    let conn = crate::account_manager::get_db_connection(handle)?;
    let result = set_dm_message_policy_conn(&conn, policy);
    crate::account_manager::return_db_connection(conn);
    result
}

pub fn list_dm_request_meta<R: Runtime>(
    handle: &AppHandle<R>,
) -> Result<Vec<DmRequestMetaRow>, String> {
    let conn = crate::account_manager::get_db_connection(handle)?;
    let result = list_dm_request_meta_conn(&conn);
    crate::account_manager::return_db_connection(conn);
    result
}

pub fn allow_incoming_dm_for_peer<R: Runtime>(
    handle: &AppHandle<R>,
    peer: &str,
) -> Result<bool, String> {
    let me = crate::account_manager::get_current_account().unwrap_or_default();
    let conn = crate::account_manager::get_db_connection(handle)?;
    let result = allow_incoming_dm_conn(&conn, &me, peer);
    crate::account_manager::return_db_connection(conn);
    result
}

pub fn touch_dm_request_after_save<R: Runtime>(
    handle: &AppHandle<R>,
    chat_id: &str,
    mine: bool,
    created_at_secs: i64,
) -> Result<(), String> {
    if !chat_id.starts_with("npub1") {
        return Ok(());
    }
    let conn = crate::account_manager::get_db_connection(handle)?;
    let result = if mine {
        upsert_dm_messaged_before_conn(&conn, chat_id, created_at_secs)
            .and_then(|_| delete_dm_request_meta_conn(&conn, chat_id))
    } else {
        insert_dm_request_meta_conn(&conn, chat_id, created_at_secs)
    };
    crate::account_manager::return_db_connection(conn);
    result
}

pub fn set_dm_request_tiers<R: Runtime>(
    handle: &AppHandle<R>,
    rows: &[(String, String, bool)],
) -> Result<(), String> {
    let conn = crate::account_manager::get_db_connection(handle)?;
    let result = (|| {
        for (npub, tier, verified) in rows {
            set_dm_request_tier_conn(&conn, npub, tier, *verified)?;
        }
        Ok(())
    })();
    crate::account_manager::return_db_connection(conn);
    result
}

pub async fn list_dm_request_classify_inputs<R: Runtime>(
    handle: &AppHandle<R>,
) -> Result<Vec<DmRequestClassifyInput>, String> {
    let me = crate::account_manager::get_current_account().unwrap_or_default();
    let conn = crate::account_manager::get_db_connection(handle)?;
    let rows = list_dm_request_classify_rows_conn(&conn, &me);
    crate::account_manager::return_db_connection(conn);
    let rows = rows?;
    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        let first_inbound_text = match row.stored_content {
            Some(cipher) if !cipher.is_empty() => {
                internal_decrypt(cipher).await.unwrap_or_default()
            }
            _ => String::new(),
        };
        out.push(DmRequestClassifyInput {
            peer_npub: row.peer,
            first_seen_at: row.first_seen_at,
            tier: row.tier,
            first_inbound_text,
            inbound_in_burst_window: row.inbound_in_burst_window,
            no_profile: row.no_profile,
            shares_squad: row.shares_squad,
            messaged_before: row.messaged_before,
            verified_username: row.verified_username,
        });
    }
    Ok(out)
}

pub fn accept_dm_requests<R: Runtime>(
    handle: &AppHandle<R>,
    npubs: &[String],
) -> Result<(), String> {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let conn = crate::account_manager::get_db_connection(handle)?;
    let result = accept_dm_requests_conn(&conn, npubs, now);
    crate::account_manager::return_db_connection(conn);
    result
}

pub fn stale_spam_request_npubs<R: Runtime>(
    handle: &AppHandle<R>,
    now_secs: i64,
) -> Result<Vec<String>, String> {
    let conn = crate::account_manager::get_db_connection(handle)?;
    let result = stale_spam_request_npubs_conn(&conn, now_secs);
    crate::account_manager::return_db_connection(conn);
    result
}

pub fn record_policy_skipped_giftwrap_conn(
    conn: &rusqlite::Connection,
    wrapper_id: &str,
) -> Result<(), String> {
    let id = wrapper_id.trim();
    if id.is_empty() {
        return Err("wrapper_id required".to_string());
    }
    conn.execute(
        "INSERT OR IGNORE INTO dm_policy_skipped_giftwraps (wrapper_id) VALUES (?1)",
        rusqlite::params![id],
    )
    .map_err(|e| format!("Failed to record policy-skipped giftwrap: {e}"))?;
    Ok(())
}

pub fn policy_skipped_giftwrap_conn(
    conn: &rusqlite::Connection,
    wrapper_id: &str,
) -> Result<bool, String> {
    let exists: i32 = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM dm_policy_skipped_giftwraps WHERE wrapper_id = ?1)",
            rusqlite::params![wrapper_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to read policy-skipped giftwrap: {e}"))?;
    Ok(exists != 0)
}

/// Remove every policy-skipped wrapper id and return them for a refetch.
pub fn take_policy_skipped_giftwraps_conn(
    conn: &rusqlite::Connection,
) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare("SELECT wrapper_id FROM dm_policy_skipped_giftwraps")
        .map_err(|e| format!("Failed to list policy-skipped giftwraps: {e}"))?;
    let ids = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| format!("Failed to query policy-skipped giftwraps: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to collect policy-skipped giftwraps: {e}"))?;
    drop(stmt);
    conn.execute("DELETE FROM dm_policy_skipped_giftwraps", [])
        .map_err(|e| format!("Failed to clear policy-skipped giftwraps: {e}"))?;
    Ok(ids)
}

pub fn restore_policy_skipped_giftwraps_conn(
    conn: &rusqlite::Connection,
    wrapper_ids: &[String],
) -> Result<(), String> {
    for id in wrapper_ids {
        record_policy_skipped_giftwrap_conn(conn, id)?;
    }
    Ok(())
}

pub async fn record_policy_skipped_giftwrap<R: Runtime>(
    handle: &AppHandle<R>,
    wrapper_id: &str,
) -> Result<(), String> {
    let conn = crate::account_manager::get_db_connection(handle)?;
    let result = record_policy_skipped_giftwrap_conn(&conn, wrapper_id);
    crate::account_manager::return_db_connection(conn);
    result
}

pub fn take_policy_skipped_giftwraps<R: Runtime>(
    handle: &AppHandle<R>,
) -> Result<Vec<String>, String> {
    let conn = crate::account_manager::get_db_connection(handle)?;
    let result = take_policy_skipped_giftwraps_conn(&conn);
    crate::account_manager::return_db_connection(conn);
    result
}

pub fn restore_policy_skipped_giftwraps<R: Runtime>(
    handle: &AppHandle<R>,
    wrapper_ids: &[String],
) -> Result<(), String> {
    let conn = crate::account_manager::get_db_connection(handle)?;
    let result = restore_policy_skipped_giftwraps_conn(&conn, wrapper_ids);
    crate::account_manager::return_db_connection(conn);
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::messaging::{delete_chat_conn, upsert_dm_deletion_cutoff_conn};

    fn in_memory_app_conn() -> rusqlite::Connection {
        let mut conn = rusqlite::Connection::open_in_memory().expect("in-memory db");
        crate::migrations::run_migrations(&mut conn).expect("migrations");
        conn
    }

    fn insert_dm_chat(conn: &rusqlite::Connection, peer: &str, created_at: i64) -> i64 {
        conn.execute(
            "INSERT INTO chats (chat_identifier, chat_type, participants, created_at)
             VALUES (?1, 0, '[]', ?2)",
            rusqlite::params![peer, created_at],
        )
        .unwrap();
        conn.query_row(
            "SELECT id FROM chats WHERE chat_identifier = ?1",
            rusqlite::params![peer],
            |row| row.get(0),
        )
        .unwrap()
    }

    fn insert_event(
        conn: &rusqlite::Connection,
        id: &str,
        chat_id: i64,
        created_at: i64,
        mine: i32,
        content: &str,
    ) {
        conn.execute(
            "INSERT INTO events (id, chat_id, kind, content, tags, created_at, received_at, mine)
             VALUES (?1, ?2, 14, ?3, '[]', ?4, ?4, ?5)",
            rusqlite::params![id, chat_id, content, created_at, mine],
        )
        .unwrap();
    }

    #[test]
    fn migration_backfills_request_meta_and_prior_outbound() {
        let conn = in_memory_app_conn();
        let request = "npub1requestpeerxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
        let friend = "npub1friendpeerxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
        let req_id = insert_dm_chat(&conn, request, 1_000);
        let friend_id = insert_dm_chat(&conn, friend, 1_000);
        insert_event(&conn, "in1", req_id, 1_100, 0, "hi");
        insert_event(&conn, "out1", friend_id, 1_200, 1, "yo");
        insert_event(&conn, "in2", friend_id, 1_300, 0, "hey");

        // Re-run the backfill statements to simulate idempotent first-run on an already-migrated empty set
        // that received chats after migrate. Production migrate already ran on empty; seed then insert.
        conn.execute_batch(
            "INSERT OR IGNORE INTO dm_request_meta (peer_npub, first_seen_at, tier, verified_username)
             SELECT c.chat_identifier,
                    COALESCE((SELECT MIN(e.created_at) FROM events e WHERE e.chat_id = c.id AND e.kind IN (14, 15) AND e.mine = 0), c.created_at),
                    'unknown', 0
             FROM chats c
             WHERE c.chat_type = 0
               AND EXISTS (SELECT 1 FROM events e WHERE e.chat_id = c.id AND e.kind IN (14, 15) AND e.mine = 0)
               AND NOT EXISTS (SELECT 1 FROM events e WHERE e.chat_id = c.id AND e.kind IN (14, 15) AND e.mine = 1);
             INSERT OR IGNORE INTO dm_messaged_before (peer_npub, at)
             SELECT c.chat_identifier,
                    COALESCE((SELECT MIN(e.created_at) FROM events e WHERE e.chat_id = c.id AND e.kind IN (14, 15) AND e.mine = 1), c.created_at)
             FROM chats c
             WHERE c.chat_type = 0
               AND EXISTS (SELECT 1 FROM events e WHERE e.chat_id = c.id AND e.kind IN (14, 15) AND e.mine = 1);",
        )
        .unwrap();

        let meta = list_dm_request_meta_conn(&conn).unwrap();
        assert!(meta
            .iter()
            .any(|r| r.peer_npub == request && r.tier == "unknown"));
        assert!(!meta.iter().any(|r| r.peer_npub == friend));
        assert!(messaged_before_conn(&conn, friend).unwrap());
        assert!(!messaged_before_conn(&conn, request).unwrap());

        insert_dm_request_meta_conn(&conn, request, 9).unwrap();
        let again = list_dm_request_meta_conn(&conn).unwrap();
        let row = again.iter().find(|r| r.peer_npub == request).unwrap();
        assert_eq!(row.first_seen_at, 1_100);
        assert_eq!(row.tier, "unknown");
    }

    #[test]
    fn default_policy_is_everyone() {
        let conn = in_memory_app_conn();
        assert_eq!(
            get_dm_message_policy_conn(&conn).unwrap(),
            DmMessagePolicy::Everyone
        );
        set_dm_message_policy_conn(&conn, DmMessagePolicy::Nobody).unwrap();
        assert_eq!(
            get_dm_message_policy_conn(&conn).unwrap(),
            DmMessagePolicy::Nobody
        );
    }

    #[test]
    fn shares_squad_requires_both_members() {
        let conn = in_memory_app_conn();
        let me = "npub1mexxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
        let peer = "npub1squadpeerxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
        conn.execute(
            "INSERT INTO chats (chat_identifier, chat_type, participants, created_at)
             VALUES ('group1', 1, ?1, 1)",
            rusqlite::params![serde_json::to_string(&vec![me, peer]).unwrap()],
        )
        .unwrap();
        assert!(peer_shares_squad_conn(&conn, me, peer).unwrap());
        assert!(!peer_shares_squad_conn(
            &conn,
            me,
            "npub1otherxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
        )
        .unwrap());
    }

    #[test]
    fn squads_policy_drops_stranger_without_existing_chat() {
        let conn = in_memory_app_conn();
        set_dm_message_policy_conn(&conn, DmMessagePolicy::Squads).unwrap();
        let me = "npub1mexxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
        let peer = "npub1strangerxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
        assert!(!allow_incoming_dm_conn(&conn, me, peer).unwrap());
        insert_dm_chat(&conn, peer, 1);
        assert!(allow_incoming_dm_conn(&conn, me, peer).unwrap());
    }

    #[test]
    fn missing_profile_is_not_empty() {
        let conn = in_memory_app_conn();
        let absent = "npub1noprofilexxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
        let empty = "npub1emptyprofilexxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
        let named = "npub1namedprofilexxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
        conn.execute(
            "INSERT INTO profiles (npub) VALUES (?1)",
            rusqlite::params![empty],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO profiles (npub, name) VALUES (?1, 'Ada')",
            rusqlite::params![named],
        )
        .unwrap();
        assert!(!profile_lacks_public_metadata_conn(&conn, absent).unwrap());
        assert!(profile_lacks_public_metadata_conn(&conn, empty).unwrap());
        assert!(!profile_lacks_public_metadata_conn(&conn, named).unwrap());
    }

    #[test]
    fn purge_selects_old_spam_only() {
        let conn = in_memory_app_conn();
        let now = 2_000_000_000;
        let old = now - SPAM_RETENTION_SECS - 10;
        let spam = "npub1oldspamxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
        let fresh = "npub1freshspamxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
        let known = "npub1knownreqxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
        let spam_id = insert_dm_chat(&conn, spam, old);
        let fresh_id = insert_dm_chat(&conn, fresh, now);
        let known_id = insert_dm_chat(&conn, known, old);
        insert_event(&conn, "s1", spam_id, old, 0, "buy");
        insert_event(&conn, "f1", fresh_id, now, 0, "buy");
        insert_event(&conn, "k1", known_id, old, 0, "hi");
        insert_dm_request_meta_conn(&conn, spam, old).unwrap();
        insert_dm_request_meta_conn(&conn, fresh, now).unwrap();
        insert_dm_request_meta_conn(&conn, known, old).unwrap();
        set_dm_request_tier_conn(&conn, spam, "spam", false).unwrap();
        set_dm_request_tier_conn(&conn, fresh, "spam", false).unwrap();
        set_dm_request_tier_conn(&conn, known, "known", false).unwrap();

        let stale = stale_spam_request_npubs_conn(&conn, now).unwrap();
        assert_eq!(stale, vec![spam.to_string()]);

        upsert_dm_deletion_cutoff_conn(&conn, spam, now).unwrap();
        delete_chat_conn(&conn, spam).unwrap();
        let remaining: i32 = conn
            .query_row(
                "SELECT COUNT(*) FROM dm_request_meta WHERE peer_npub = ?1",
                rusqlite::params![spam],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(remaining, 0);
        assert!(!messaged_before_conn(&conn, spam).unwrap());
        assert!(
            crate::db::messaging::get_dm_deletion_cutoff_conn(&conn, spam)
                .unwrap()
                .is_some()
        );
        let kept = list_dm_request_meta_conn(&conn).unwrap();
        assert!(kept.iter().any(|r| r.peer_npub == fresh));
        assert!(kept.iter().any(|r| r.peer_npub == known));
    }

    #[test]
    fn accept_without_outbound_sets_has_from_me() {
        let conn = in_memory_app_conn();
        let peer = "npub1acceptpeerxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
        let chat_id = insert_dm_chat(&conn, peer, 1_000);
        insert_event(&conn, "in1", chat_id, 1_100, 0, "hi");
        insert_dm_request_meta_conn(&conn, peer, 1_100).unwrap();

        let (from_me, from_them) =
            super::super::messaging::get_dm_sent_received_conn(&conn, chat_id, peer).unwrap();
        assert!(!from_me);
        assert!(from_them);

        accept_dm_requests_conn(&conn, &[peer.to_string()], 2_000).unwrap();
        assert!(dm_request_accepted_conn(&conn, peer).unwrap());
        assert!(messaged_before_conn(&conn, peer).unwrap());
        let meta = list_dm_request_meta_conn(&conn).unwrap();
        assert!(!meta.iter().any(|r| r.peer_npub == peer));

        let (from_me, from_them) =
            super::super::messaging::get_dm_sent_received_conn(&conn, chat_id, peer).unwrap();
        assert!(from_me);
        assert!(from_them);

        delete_chat_conn(&conn, peer).unwrap();
        assert!(!dm_request_accepted_conn(&conn, peer).unwrap());
        assert!(messaged_before_conn(&conn, peer).unwrap());

        let again = insert_dm_chat(&conn, peer, 3_000);
        insert_event(&conn, "in2", again, 3_100, 0, "again");
        let (from_me, from_them) =
            super::super::messaging::get_dm_sent_received_conn(&conn, again, peer).unwrap();
        assert!(!from_me);
        assert!(from_them);
    }

    #[test]
    fn policy_skip_round_trip_clears_until_restored() {
        let conn = in_memory_app_conn();
        let id = "aa".repeat(32);
        record_policy_skipped_giftwrap_conn(&conn, &id).unwrap();
        assert!(policy_skipped_giftwrap_conn(&conn, &id).unwrap());
        let taken = take_policy_skipped_giftwraps_conn(&conn).unwrap();
        assert_eq!(taken, vec![id.clone()]);
        assert!(!policy_skipped_giftwrap_conn(&conn, &id).unwrap());
        restore_policy_skipped_giftwraps_conn(&conn, &taken).unwrap();
        assert!(policy_skipped_giftwrap_conn(&conn, &id).unwrap());
    }
}
