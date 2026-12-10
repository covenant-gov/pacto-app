//! NIP-51 private Commons follow / mute / bundle lists.

use nostr_sdk::nips::nip44::{self, Version};
use nostr_sdk::prelude::*;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::time::Duration;
use crate::commons::{ensure_commons_relays_in_pool, normalize_commons_tag};
use crate::get_nostr_client;
use crate::nostr_sign;

pub const KIND_MUTE: u16 = 10_000;
pub const KIND_FOLLOW: u16 = 10_015;
pub const KIND_BUNDLE: u16 = 30_015;
pub const KIND_FOLLOW_SET: u16 = 30_000;
pub const D_FOLLOWED_REGIONS: &str = "pacto_followed_regions";

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct ListTag {
    pub kind: String,
    pub value: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommonsBundleDto {
    pub id: String,
    pub title: String,
    pub tags: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FollowedRegion {
    pub code: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub until: Option<u64>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CommonsListsState {
    pub followed_tags: Vec<String>,
    pub followed_bundles: Vec<String>,
    pub muted_tags: Vec<String>,
    pub bundles: Vec<CommonsBundleDto>,
    #[serde(default)]
    pub followed_regions: Vec<FollowedRegion>,
}

fn session_keys() -> Result<Keys, String> {
    let phrase =
        crate::mnemonic_seed_get().ok_or_else(|| "unlocked session required".to_string())?;
    Keys::from_mnemonic(phrase, None).map_err(|e| e.to_string())
}

fn encrypt_private_wire(keys: &Keys, rows: &[Vec<String>]) -> Result<String, String> {
    let json = serde_json::to_string(rows).map_err(|e| e.to_string())?;
    nip44::encrypt(
        keys.secret_key(),
        &keys.public_key(),
        json.as_bytes(),
        Version::V2,
    )
    .map_err(|e| e.to_string())
}

fn encrypt_private_items(keys: &Keys, items: &[ListTag]) -> Result<String, String> {
    let rows: Vec<Vec<String>> = items_as_wire(items)
        .into_iter()
        .map(|pair| pair.to_vec())
        .collect();
    encrypt_private_wire(keys, &rows)
}

fn decrypt_private_wire(keys: &Keys, content: &str) -> Result<Vec<Vec<String>>, String> {
    if content.trim().is_empty() {
        return Ok(vec![]);
    }
    let plain = nip44::decrypt(keys.secret_key(), &keys.public_key(), content.as_bytes())
        .map_err(|e| e.to_string())?;
    serde_json::from_str(&plain).map_err(|e| e.to_string())
}

fn items_as_wire(items: &[ListTag]) -> Vec<[String; 2]> {
    items
        .iter()
        .map(|i| [i.kind.clone(), i.value.clone()])
        .collect()
}

pub fn decrypt_private_items(keys: &Keys, content: &str) -> Result<Vec<ListTag>, String> {
    if content.trim().is_empty() {
        return Ok(vec![]);
    }
    let plain = nip44::decrypt(keys.secret_key(), &keys.public_key(), content.as_bytes())
        .map_err(|e| e.to_string())?;
    parse_private_tag_json(&plain)
}

fn parse_private_tag_json(plain: &str) -> Result<Vec<ListTag>, String> {
    let raw: Vec<Vec<String>> = serde_json::from_str(plain).map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in raw {
        if row.len() < 2 {
            continue;
        }
        out.push(ListTag {
            kind: row[0].clone(),
            value: row[1].clone(),
        });
    }
    Ok(out)
}

pub fn parse_followed_region_wire(rows: &[Vec<String>]) -> Vec<FollowedRegion> {
    let mut out = Vec::new();
    for row in rows {
        if row.len() < 3 {
            continue;
        }
        if row[0] != "l" {
            continue;
        }
        if row.get(2).map(String::as_str) != Some(crate::commons_regions::PACTO_REGION_LABEL) {
            continue;
        }
        let Some(region) = crate::commons_regions::resolve_region(&row[1]) else {
            continue;
        };
        let until = row.get(3).and_then(|s| s.parse::<u64>().ok()).filter(|&n| n > 0);
        out.retain(|r: &FollowedRegion| r.code != region.code);
        out.push(FollowedRegion {
            code: region.code.clone(),
            until,
        });
    }
    out
}

pub fn followed_regions_as_wire(items: &[FollowedRegion]) -> Vec<Vec<String>> {
    items
        .iter()
        .map(|r| {
            let mut row = vec![
                "l".into(),
                r.code.clone(),
                crate::commons_regions::PACTO_REGION_LABEL.into(),
            ];
            if let Some(until) = r.until {
                row.push(until.to_string());
            }
            row
        })
        .collect()
}

pub fn active_followed_regions(items: &[FollowedRegion], now: u64) -> Vec<FollowedRegion> {
    items
        .iter()
        .filter(|r| r.until.map(|u| u >= now).unwrap_or(true))
        .cloned()
        .collect()
}

fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn bundle_id_ok(raw: &str) -> bool {
    let t = raw.trim();
    if t.is_empty() || t.len() > 32 {
        return false;
    }
    t.bytes()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
}

fn t_items(tags: &[String]) -> Vec<ListTag> {
    let mut out = Vec::new();
    for raw in tags {
        if let Some(t) = normalize_commons_tag(raw) {
            if t != "new" && !out.iter().any(|i: &ListTag| i.kind == "t" && i.value == t) {
                out.push(ListTag {
                    kind: "t".into(),
                    value: t,
                });
            }
        }
    }
    out
}

fn values_of(items: &[ListTag], kind: &str) -> Vec<String> {
    items
        .iter()
        .filter(|i| i.kind == kind)
        .map(|i| i.value.clone())
        .collect()
}

fn cache_row(
    conn: &Connection,
    kind: u16,
    d: &str,
    event_id: &str,
    created_at: i64,
    items: &[ListTag],
    title: Option<&str>,
) -> Result<(), String> {
    let json = serde_json::to_string(items).map_err(|e| e.to_string())?;
    conn.execute(
        r#"INSERT INTO commons_nip51_lists (kind, d, event_id, created_at, items_json, title)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6)
           ON CONFLICT(kind, d) DO UPDATE SET
             event_id = excluded.event_id,
             created_at = excluded.created_at,
             items_json = excluded.items_json,
             title = excluded.title
           WHERE excluded.created_at >= commons_nip51_lists.created_at"#,
        params![kind as i64, d, event_id, created_at, json, title],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

fn read_row(conn: &Connection, kind: u16, d: &str) -> Result<Option<(Vec<ListTag>, Option<String>)>, String> {
    let row: Option<(String, Option<String>)> = conn
        .query_row(
            "SELECT items_json, title FROM commons_nip51_lists WHERE kind = ?1 AND d = ?2",
            params![kind as i64, d],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    let Some((json, title)) = row else {
        return Ok(None);
    };
    let items: Vec<ListTag> = serde_json::from_str(&json).map_err(|e| e.to_string())?;
    Ok(Some((items, title)))
}

fn cache_followed_regions(
    conn: &Connection,
    event_id: &str,
    created_at: i64,
    items: &[FollowedRegion],
) -> Result<(), String> {
    let json = serde_json::to_string(items).map_err(|e| e.to_string())?;
    conn.execute(
        r#"INSERT INTO commons_nip51_lists (kind, d, event_id, created_at, items_json, title)
           VALUES (?1, ?2, ?3, ?4, ?5, NULL)
           ON CONFLICT(kind, d) DO UPDATE SET
             event_id = excluded.event_id,
             created_at = excluded.created_at,
             items_json = excluded.items_json,
             title = excluded.title
           WHERE excluded.created_at >= commons_nip51_lists.created_at"#,
        params![
            KIND_FOLLOW_SET as i64,
            D_FOLLOWED_REGIONS,
            event_id,
            created_at,
            json
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

fn read_followed_regions(conn: &Connection) -> Result<Vec<FollowedRegion>, String> {
    let json: Option<String> = conn
        .query_row(
            "SELECT items_json FROM commons_nip51_lists WHERE kind = ?1 AND d = ?2",
            params![KIND_FOLLOW_SET as i64, D_FOLLOWED_REGIONS],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    let Some(json) = json else {
        return Ok(vec![]);
    };
    serde_json::from_str(&json).map_err(|e| e.to_string())
}

fn delete_row(conn: &Connection, kind: u16, d: &str) -> Result<(), String> {
    conn.execute(
        "DELETE FROM commons_nip51_lists WHERE kind = ?1 AND d = ?2",
        params![kind as i64, d],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn lists_state_from_db(conn: &Connection) -> Result<CommonsListsState, String> {
    let follow = read_row(conn, KIND_FOLLOW, "")?.unwrap_or((vec![], None));
    let mute = read_row(conn, KIND_MUTE, "")?.unwrap_or((vec![], None));
    let mut stmt = conn
        .prepare("SELECT d, items_json, title FROM commons_nip51_lists WHERE kind = ?1")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![KIND_BUNDLE as i64], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
            ))
        })
        .map_err(|e| e.to_string())?;
    let mut bundles = Vec::new();
    for row in rows {
        let (id, json, title) = row.map_err(|e| e.to_string())?;
        let items: Vec<ListTag> = serde_json::from_str(&json).unwrap_or_default();
        bundles.push(CommonsBundleDto {
            id,
            title: title.unwrap_or_default(),
            tags: values_of(&items, "t"),
        });
    }
    bundles.sort_by(|a, b| a.title.cmp(&b.title).then(a.id.cmp(&b.id)));
    let followed_regions =
        active_followed_regions(&read_followed_regions(conn).unwrap_or_default(), now_secs());
    Ok(CommonsListsState {
        followed_tags: values_of(&follow.0, "t"),
        followed_bundles: values_of(&follow.0, "a"),
        muted_tags: values_of(&mute.0, "t"),
        bundles,
        followed_regions,
    })
}

fn build_followed_regions_event(keys: &Keys, items: &[FollowedRegion]) -> Result<Event, String> {
    let content = encrypt_private_wire(keys, &followed_regions_as_wire(items))?;
    let builder =
        EventBuilder::new(Kind::from(KIND_FOLLOW_SET), content).tag(Tag::identifier(D_FOLLOWED_REGIONS));
    nostr_sign::sign_with(builder, keys)
}

fn build_list_event(
    keys: &Keys,
    kind: u16,
    d: Option<&str>,
    title: Option<&str>,
    items: &[ListTag],
) -> Result<Event, String> {
    let content = encrypt_private_items(keys, items)?;
    let mut builder = EventBuilder::new(Kind::from(kind), content);
    if let Some(d) = d {
        builder = builder.tag(Tag::identifier(d));
    }
    if let Some(title) = title {
        builder = builder.tag(Tag::custom(TagKind::custom("title"), [title]));
    }
    nostr_sign::sign_with(builder, keys)
}

async fn publish_list_event(event: &Event) -> Result<(), String> {
    let client = get_nostr_client().map_err(|_| "Nostr client not initialized".to_string())?;
    ensure_commons_relays_in_pool(&client).await;
    let urls = crate::trusted_relays::commons_relays();
    match client.send_event_to(urls, event).await {
        Ok(out) => {
            crate::cmds::relays::record_send_outcome(event, &out);
            crate::commons::require_relay_accept(out.success.len(), "list")
        }
        Err(_) => crate::commons::require_relay_accept(0, "list"),
    }
}

fn ingest_list_event(conn: &Connection, keys: &Keys, event: &Event) -> Result<(), String> {
    let kind = event.kind.as_u16();
    if event.pubkey != keys.public_key() {
        return Ok(());
    }
    if kind == KIND_FOLLOW_SET {
        if event.tags.identifier() != Some(D_FOLLOWED_REGIONS) {
            return Ok(());
        }
        let wire = decrypt_private_wire(keys, &event.content)?;
        let items = parse_followed_region_wire(&wire);
        cache_followed_regions(
            conn,
            &event.id.to_hex(),
            event.created_at.as_secs() as i64,
            &items,
        )?;
        return Ok(());
    }
    if kind != KIND_MUTE && kind != KIND_FOLLOW && kind != KIND_BUNDLE {
        return Ok(());
    }
    let items = decrypt_private_items(keys, &event.content)?;
    let d = event.tags.identifier().unwrap_or("").to_string();
    let title = crate::nostr_tags::custom_content(&event.tags, "title").map(|s| s.to_string());
    cache_row(
        conn,
        kind,
        &d,
        &event.id.to_hex(),
        event.created_at.as_secs() as i64,
        &items,
        title.as_deref(),
    )
}

async fn with_db<T, F>(f: F) -> Result<T, String>
where
    F: FnOnce(&Connection) -> Result<T, String>,
{
    let handle = crate::TAURI_APP
        .get()
        .ok_or_else(|| "App handle not initialized".to_string())?;
    let conn = crate::account_manager::get_db_connection(handle)?;
    let out = f(&conn);
    crate::account_manager::return_db_connection(conn);
    out
}

fn apply_t_toggle(items: &mut Vec<ListTag>, tag: &str, add: bool) {
    items.retain(|i| !(i.kind == "t" && i.value == tag));
    if add {
        items.push(ListTag {
            kind: "t".into(),
            value: tag.to_string(),
        });
    }
}

async fn replace_simple_list(kind: u16, mutate: impl FnOnce(&mut Vec<ListTag>)) -> Result<CommonsListsState, String> {
    let keys = session_keys()?;
    let (event, items) = with_db(|conn| {
        let (mut items, _) = read_row(conn, kind, "")?.unwrap_or((vec![], None));
        mutate(&mut items);
        let event = build_list_event(&keys, kind, None, None, &items)?;
        Ok((event, items))
    })
    .await?;
    publish_list_event(&event).await?;
    with_db(|conn| {
        cache_row(
            conn,
            kind,
            "",
            &event.id.to_hex(),
            event.created_at.as_secs() as i64,
            &items,
            None,
        )?;
        lists_state_from_db(conn)
    })
    .await
}

#[tauri::command]
pub fn commons_lists_cached() -> Result<CommonsListsState, String> {
    let handle = crate::TAURI_APP
        .get()
        .ok_or_else(|| "App handle not initialized".to_string())?;
    let conn = crate::account_manager::get_db_connection(handle)?;
    let state = lists_state_from_db(&conn);
    crate::account_manager::return_db_connection(conn);
    state
}

#[tauri::command]
pub async fn commons_lists_sync() -> Result<CommonsListsState, String> {
    let keys = session_keys()?;
    let client = get_nostr_client().map_err(|_| "Nostr client not initialized".to_string())?;
    ensure_commons_relays_in_pool(&client).await;
    let urls = crate::trusted_relays::commons_relays();
    let filter = Filter::new().author(keys.public_key()).kinds([
        Kind::from(KIND_MUTE),
        Kind::from(KIND_FOLLOW),
        Kind::from(KIND_BUNDLE),
        Kind::from(KIND_FOLLOW_SET),
    ]);
    let mut events = client
        .stream_events_from(urls, filter, Duration::from_secs(8))
        .await
        .map_err(|e| e.to_string())?;
    let mut collected = Vec::new();
    use futures_util::StreamExt;
    while let Some(event) = events.next().await {
        collected.push(event);
    }
    let (state, prune_event) = with_db(|conn| {
        for event in &collected {
            let _ = ingest_list_event(conn, &keys, event);
        }
        let stored = read_followed_regions(conn)?;
        let active = active_followed_regions(&stored, now_secs());
        let prune_event = if active.len() != stored.len() {
            let event = build_followed_regions_event(&keys, &active)?;
            cache_followed_regions(
                conn,
                &event.id.to_hex(),
                event.created_at.as_secs() as i64,
                &active,
            )?;
            Some(event)
        } else {
            None
        };
        Ok((lists_state_from_db(conn)?, prune_event))
    })
    .await?;
    if let Some(event) = prune_event {
        let _ = publish_list_event(&event).await;
    }
    Ok(state)
}

#[tauri::command]
pub async fn commons_follow_tag(tag: String, follow: bool) -> Result<CommonsListsState, String> {
    let Some(t) = normalize_commons_tag(&tag) else {
        return Err("Invalid tag".into());
    };
    if t == "new" {
        return Err("Reserved tag".into());
    }
    replace_simple_list(KIND_FOLLOW, |items| apply_t_toggle(items, &t, follow)).await
}

#[tauri::command]
pub async fn commons_mute_tag(tag: String, mute: bool) -> Result<CommonsListsState, String> {
    let Some(t) = normalize_commons_tag(&tag) else {
        return Err("Invalid tag".into());
    };
    if t == "new" {
        return Err("Reserved tag".into());
    }
    replace_simple_list(KIND_MUTE, |items| apply_t_toggle(items, &t, mute)).await
}

#[tauri::command]
pub async fn commons_bundle_upsert(
    id: String,
    title: String,
    tags: Vec<String>,
) -> Result<CommonsListsState, String> {
    if !bundle_id_ok(&id) {
        return Err("Invalid bundle id".into());
    }
    let title = title.trim();
    if title.is_empty() || title.len() > 64 {
        return Err("Invalid bundle title".into());
    }
    let items = t_items(&tags);
    let keys = session_keys()?;
    let event = build_list_event(&keys, KIND_BUNDLE, Some(&id), Some(title), &items)?;
    publish_list_event(&event).await?;
    with_db(|conn| {
        cache_row(
            conn,
            KIND_BUNDLE,
            &id,
            &event.id.to_hex(),
            event.created_at.as_secs() as i64,
            &items,
            Some(title),
        )?;
        lists_state_from_db(conn)
    })
    .await
}

#[tauri::command]
pub async fn commons_bundle_delete(id: String) -> Result<CommonsListsState, String> {
    if !bundle_id_ok(&id) {
        return Err("Invalid bundle id".into());
    }
    let keys = session_keys()?;
    let event = build_list_event(&keys, KIND_BUNDLE, Some(&id), None, &[])?;
    publish_list_event(&event).await?;
    with_db(|conn| {
        delete_row(conn, KIND_BUNDLE, &id)?;
        lists_state_from_db(conn)
    })
    .await
}

#[tauri::command]
pub async fn commons_follow_region(
    code: String,
    follow: bool,
    until: Option<u64>,
) -> Result<CommonsListsState, String> {
    let Some(region) = crate::commons_regions::resolve_region(&code) else {
        return Err("Unknown region".into());
    };
    let now = now_secs();
    if follow {
        if let Some(u) = until {
            if u < now {
                return Err("Until must be in the future".into());
            }
        }
    }
    let keys = session_keys()?;
    let (event, items) = with_db(|conn| {
        let mut items = active_followed_regions(&read_followed_regions(conn)?, now);
        items.retain(|i| i.code != region.code);
        if follow {
            items.push(FollowedRegion {
                code: region.code.clone(),
                until,
            });
        }
        let event = build_followed_regions_event(&keys, &items)?;
        Ok((event, items))
    })
    .await?;
    publish_list_event(&event).await?;
    with_db(|conn| {
        cache_followed_regions(
            conn,
            &event.id.to_hex(),
            event.created_at.as_secs() as i64,
            &items,
        )?;
        lists_state_from_db(conn)
    })
    .await
}

#[tauri::command]
pub async fn commons_follow_bundle(coord: String, follow: bool) -> Result<CommonsListsState, String> {
    replace_simple_list(KIND_FOLLOW, |items| {
        items.retain(|i| !(i.kind == "a" && i.value == coord));
        if follow {
            items.push(ListTag {
                kind: "a".into(),
                value: coord,
            });
        }
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::migrations::run_migrations;

    fn conn() -> Connection {
        let mut c = Connection::open_in_memory().unwrap();
        run_migrations(&mut c).unwrap();
        c
    }

    #[test]
    fn private_items_are_not_on_event_tags() {
        let keys = Keys::generate();
        let items = vec![ListTag {
            kind: "t".into(),
            value: "neo".into(),
        }];
        let event = build_list_event(&keys, KIND_FOLLOW, None, None, &items).unwrap();
        assert_eq!(event.kind, Kind::from(KIND_FOLLOW));
        let t_tags: Vec<_> = event
            .tags
            .iter()
            .filter(|t| crate::nostr_tags::is_letter(t, Alphabet::T))
            .collect();
        assert!(t_tags.is_empty());
        assert!(!event.content.contains("neo"));
        let decoded = decrypt_private_items(&keys, &event.content).unwrap();
        assert_eq!(decoded, items);
    }

    #[test]
    fn second_device_loads_fixture_event() {
        let keys = Keys::generate();
        let items = vec![
            ListTag {
                kind: "t".into(),
                value: "dao".into(),
            },
            ListTag {
                kind: "t".into(),
                value: "art".into(),
            },
        ];
        let event = build_list_event(&keys, KIND_MUTE, None, None, &items).unwrap();
        let json = nostr_sign::event_json(&event);
        let parsed = Event::from_json(json.as_bytes()).unwrap();
        let decoded = decrypt_private_items(&keys, &parsed.content).unwrap();
        assert_eq!(decoded, items);
        let c = conn();
        ingest_list_event(&c, &keys, &parsed).unwrap();
        let state = lists_state_from_db(&c).unwrap();
        assert_eq!(state.muted_tags, vec!["dao".to_string(), "art".to_string()]);
    }

    #[test]
    fn bundle_event_has_public_title_only() {
        let keys = Keys::generate();
        let items = t_items(&["neo".into(), "dao".into()]);
        let event =
            build_list_event(&keys, KIND_BUNDLE, Some("labor"), Some("Labor"), &items).unwrap();
        assert_eq!(event.kind, Kind::from(KIND_BUNDLE));
        assert_eq!(event.tags.identifier(), Some("labor"));
        assert!(event.content.contains("neo") == false);
        let decoded = decrypt_private_items(&keys, &event.content).unwrap();
        assert_eq!(values_of(&decoded, "t"), vec!["neo".to_string(), "dao".to_string()]);
    }

    #[test]
    fn followed_region_event_hides_codes_from_public_tags() {
        let keys = Keys::generate();
        let items = vec![FollowedRegion {
            code: "es-ct-barcelona".into(),
            until: Some(1_800_000_000),
        }];
        let event = build_followed_regions_event(&keys, &items).unwrap();
        assert_eq!(event.kind, Kind::from(KIND_FOLLOW_SET));
        assert_eq!(event.tags.identifier(), Some(D_FOLLOWED_REGIONS));
        let l_tags: Vec<_> = event
            .tags
            .iter()
            .filter(|t| crate::nostr_tags::is_letter(t, Alphabet::L))
            .collect();
        assert!(l_tags.is_empty());
        assert!(!event.content.contains("barcelona"));
        assert!(!event.content.contains("es-ct"));
        let wire = decrypt_private_wire(&keys, &event.content).unwrap();
        assert_eq!(
            wire,
            vec![vec![
                "l".to_string(),
                "es-ct-barcelona".to_string(),
                "pacto.region".to_string(),
                "1800000000".to_string(),
            ]]
        );
        assert_eq!(parse_followed_region_wire(&wire), items);
    }

    #[test]
    fn followed_region_wire_drops_unknown_codes() {
        let rows = vec![
            vec![
                "l".to_string(),
                "not-a-place".to_string(),
                "pacto.region".to_string(),
            ],
            vec![
                "l".to_string(),
                "us-ca-bayarea".to_string(),
                "pacto.region".to_string(),
            ],
            vec!["t".to_string(), "neo".to_string()],
        ];
        let parsed = parse_followed_region_wire(&rows);
        assert_eq!(
            parsed,
            vec![FollowedRegion {
                code: "us-ca-bayarea".into(),
                until: None,
            }]
        );
    }

    #[test]
    fn expired_followed_regions_are_dropped() {
        let items = vec![
            FollowedRegion {
                code: "us".into(),
                until: Some(100),
            },
            FollowedRegion {
                code: "co-dc-bogota".into(),
                until: Some(200),
            },
            FollowedRegion {
                code: "es-ct-barcelona".into(),
                until: None,
            },
        ];
        let active = active_followed_regions(&items, 150);
        assert_eq!(
            active.iter().map(|r| r.code.as_str()).collect::<Vec<_>>(),
            vec!["co-dc-bogota", "es-ct-barcelona"]
        );
    }

    #[test]
    fn ingest_followed_regions_round_trip() {
        let keys = Keys::generate();
        let items = vec![FollowedRegion {
            code: "us-ca".into(),
            until: None,
        }];
        let event = build_followed_regions_event(&keys, &items).unwrap();
        let c = conn();
        ingest_list_event(&c, &keys, &event).unwrap();
        let state = lists_state_from_db(&c).unwrap();
        assert_eq!(state.followed_regions, items);
    }
}
