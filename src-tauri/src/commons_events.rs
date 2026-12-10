//! Public Commons calendar events — NIP-52 kinds 31922/31923 on commons relays.

use nostr_sdk::prelude::*;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Runtime};

use crate::commons::{
    ensure_commons_relays_in_pool, require_relay_accept, COMMONS_CLIENT_TAG, COMMONS_LABEL,
};
use crate::get_nostr_client;
use crate::nostr_tags;

pub const KIND_ALL_DAY: u16 = 31922;
pub const KIND_TIMED: u16 = 31923;
pub const KIND_RSVP: u16 = 31925;
pub const COMMONS_EVENT_LABEL_VALUE: &str = "event";
pub const COMMONS_EVENT_D_PREFIX: &str = "pacto-commons/event/";
pub const ADDRESS_AFTER_APPROVAL: &str = "Address shared after approval";
const FETCH_LOOKBACK_SECS: u64 = 90 * 24 * 3600;
const RSVP_COOLDOWN_SECS: i64 = 24 * 3600;

fn kind_all_day() -> Kind {
    Kind::from_u16(KIND_ALL_DAY)
}
fn kind_timed() -> Kind {
    Kind::from_u16(KIND_TIMED)
}
fn kind_rsvp() -> Kind {
    Kind::from_u16(KIND_RSVP)
}

fn unix_now_secs() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommonsPublicEventDto {
    pub event_id: String,
    pub d_tag: String,
    pub author_npub: String,
    pub author_pubkey: String,
    pub kind: u16,
    pub title: String,
    pub summary: String,
    pub start_unix: Option<i64>,
    pub end_unix: Option<i64>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub start_tzid: String,
    pub place: String,
    pub online_link: Option<String>,
    pub region_code: Option<String>,
    pub tags: Vec<String>,
    pub status: String,
    pub expires_at: i64,
    pub squad_id: String,
    pub squad_name: Option<String>,
    pub squad_icon_url: Option<String>,
    pub mls_group_id: Option<String>,
    pub mls_event_id: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
    pub cancelled: bool,
    pub rsvp_accepted: u32,
    pub rsvp_tentative: u32,
    pub rsvp_declined: u32,
    pub my_rsvp: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommonsPublishPublicEventInput {
    pub squad_id: String,
    pub squad_name: String,
    #[serde(default)]
    pub squad_icon_url: Option<String>,
    pub mls_group_id: String,
    pub mls_event_id: String,
    pub title: String,
    pub summary: String,
    pub all_day: bool,
    #[serde(default)]
    pub start_unix: Option<i64>,
    #[serde(default)]
    pub end_unix: Option<i64>,
    #[serde(default)]
    pub start_date: Option<String>,
    #[serde(default)]
    pub end_date: Option<String>,
    pub start_tzid: String,
    pub place: String,
    #[serde(default)]
    pub online_link: Option<String>,
    #[serde(default)]
    pub region_code: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommonsPublicEventRsvpDto {
    pub event_id: String,
    pub requester_npub: String,
    pub status: String,
    pub approval: String,
    pub created_at: i64,
    pub updated_at: i64,
}

pub fn public_event_d_tag(mls_group_id: &str, mls_event_id: &str) -> String {
    format!(
        "{COMMONS_EVENT_D_PREFIX}{}/{mls_event_id}",
        mls_group_id.trim()
    )
}

fn event_label_tags() -> [Tag; 2] {
    [
        nostr_tags::uppercase_letter_tag(Alphabet::L, [COMMONS_LABEL]),
        nostr_tags::letter_tag(Alphabet::L, [COMMONS_EVENT_LABEL_VALUE, COMMONS_LABEL]),
    ]
}

fn attach_region_labels(mut builder: EventBuilder, region: Option<&str>) -> EventBuilder {
    let Some(code) = region.map(str::trim).filter(|s| !s.is_empty()) else {
        return builder;
    };
    let Ok(extra) = crate::commons_regions::region_label_tags(code) else {
        return builder;
    };
    for tag in extra {
        builder = builder.tag(tag);
    }
    builder
}

fn normalize_optional_region(raw: Option<&str>) -> Result<Option<String>, String> {
    let Some(code) = raw.map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok(None);
    };
    let leaf = crate::commons_regions::resolve_region(code)
        .ok_or_else(|| format!("Unknown region: {code}"))?;
    Ok(Some(leaf.code.clone()))
}

fn normalize_tags(tags: &[String]) -> Result<Vec<String>, String> {
    crate::commons::normalize_commons_tags(tags)
}

fn compute_expires_at(input: &CommonsPublishPublicEventInput) -> Result<i64, String> {
    if input.all_day {
        let start = input
            .start_date
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "startDate required for all-day events".to_string())?;
        let end_exclusive = input
            .end_date
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(start);
        // Treat YYYY-MM-DD as UTC midnight of that day (exclusive end → day start).
        let day = if end_exclusive == start {
            // NIP-52 all-day end is exclusive; if omitted, expire end of start day ≈ start+1d
            add_civil_day(start)?
        } else {
            end_exclusive.to_string()
        };
        civil_date_to_unix(&day)
    } else {
        let end = input
            .end_unix
            .or(input.start_unix)
            .ok_or_else(|| "endUnix or startUnix required".to_string())?;
        Ok(end)
    }
}

fn civil_date_to_unix(date: &str) -> Result<i64, String> {
    // Minimal parse YYYY-MM-DD → unix at 00:00 UTC.
    let parts: Vec<_> = date.split('-').collect();
    if parts.len() != 3 {
        return Err(format!("Invalid date: {date}"));
    }
    let y: i32 = parts[0].parse().map_err(|_| format!("Invalid date: {date}"))?;
    let m: u8 = parts[1].parse().map_err(|_| format!("Invalid date: {date}"))?;
    let d: u8 = parts[2].parse().map_err(|_| format!("Invalid date: {date}"))?;
    let month = ::time::Month::try_from(m).map_err(|_| format!("Invalid month: {date}"))?;
    let date = ::time::Date::from_calendar_date(y, month, d).map_err(|e| e.to_string())?;
    let dt = ::time::PrimitiveDateTime::new(date, ::time::Time::MIDNIGHT);
    Ok(dt.assume_utc().unix_timestamp())
}

fn add_civil_day(date: &str) -> Result<String, String> {
    let unix = civil_date_to_unix(date)? + 86_400;
    let odt = ::time::OffsetDateTime::from_unix_timestamp(unix).map_err(|e| e.to_string())?;
    Ok(format!(
        "{:04}-{:02}-{:02}",
        odt.year(),
        u8::from(odt.month()),
        odt.day()
    ))
}

/// Build a public NIP-52 event. Never includes MLS street `location`.
pub fn public_event_builder(
    input: &CommonsPublishPublicEventInput,
    d_tag: &str,
    expires_at: i64,
    cancelled: bool,
) -> Result<EventBuilder, String> {
    let place = input.place.trim();
    if place != "online" && place != "offline" {
        return Err("place must be online or offline".into());
    }
    let title = input.title.trim();
    if title.is_empty() {
        return Err("title is required".into());
    }
    let summary = input.summary.trim();
    let region = normalize_optional_region(input.region_code.as_deref())?;
    if place == "offline" && region.is_none() {
        return Err("region is required for public offline events".into());
    }
    let tags = normalize_tags(&input.tags)?;
    let kind = if input.all_day {
        kind_all_day()
    } else {
        kind_timed()
    };

    // Content: summary only — never street address.
    let mut content = summary.to_string();
    if place == "offline" {
        if !content.is_empty() {
            content.push_str("\n\n");
        }
        content.push_str(ADDRESS_AFTER_APPROVAL);
    }

    let mut builder = EventBuilder::new(kind, content)
        .tag(nostr_tags::d_tag([d_tag]))
        .tag(nostr_tags::custom_tag("title", [title]))
        .tag(Tag::expiration(Timestamp::from_secs(expires_at as u64)))
        .tag(nostr_tags::custom_tag("client", [COMMONS_CLIENT_TAG]));

    if !summary.is_empty() {
        builder = builder.tag(nostr_tags::custom_tag("summary", [summary]));
    }
    if cancelled {
        builder = builder.tag(nostr_tags::custom_tag("status", ["cancelled"]));
    }

    if input.all_day {
        let start = input
            .start_date
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "startDate required".to_string())?;
        builder = builder.tag(nostr_tags::custom_tag("start", [start]));
        if let Some(end) = input.end_date.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            builder = builder.tag(nostr_tags::custom_tag("end", [end]));
        }
    } else {
        let start = input
            .start_unix
            .ok_or_else(|| "startUnix required".to_string())?;
        builder = builder.tag(nostr_tags::custom_tag("start", [start.to_string()]));
        if let Some(end) = input.end_unix {
            builder = builder.tag(nostr_tags::custom_tag("end", [end.to_string()]));
        }
        let tz = input.start_tzid.trim();
        if !tz.is_empty() {
            builder = builder.tag(nostr_tags::custom_tag("start_tzid", [tz]));
        }
    }

    if place == "online" {
        if let Some(link) = input
            .online_link
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            if !online_location_ok(link) {
                return Err("online link must be an http or https URL".into());
            }
            builder = builder.tag(nostr_tags::custom_tag("location", [link]));
        }
    } else {
        builder = builder.tag(nostr_tags::custom_tag("location", [ADDRESS_AFTER_APPROVAL]));
    }

    for tag in event_label_tags() {
        builder = builder.tag(tag);
    }
    builder = attach_region_labels(builder, region.as_deref());
    for t in &tags {
        builder = builder.tag(nostr_tags::letter_tag(Alphabet::T, [t.as_str()]));
    }
    Ok(builder)
}

fn online_location_ok(s: &str) -> bool {
    let lower = s.to_lowercase();
    lower.starts_with("https://") || lower.starts_with("http://")
}

async fn send_commons_event(client: &Client, event: &Event, what: &str) -> Result<(), String> {
    ensure_commons_relays_in_pool(client).await;
    let urls = crate::trusted_relays::commons_relays();
    match client.send_event_to(urls, event).await {
        Ok(out) => {
            crate::cmds::relays::record_send_outcome(event, &out);
            require_relay_accept(out.success.len(), what)
        }
        Err(_) => require_relay_accept(0, what),
    }
}

fn cancel_deletion_builder(event_id: EventId, coord: Coordinate, kind: Kind) -> EventBuilder {
    let mut builder = EventBuilder::delete(
        EventDeletionRequest::new()
            .id(event_id)
            .coordinate(coord),
    )
    .tag(nostr_tags::k_tag(kind));
    for tag in event_label_tags() {
        builder = builder.tag(tag);
    }
    builder
}

fn ensure_tables(conn: &rusqlite::Connection) -> Result<(), String> {
    // Migrations own schema; keep a minimal CREATE IF NOT EXISTS for unit tests.
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS commons_public_events (
            event_id TEXT PRIMARY KEY NOT NULL,
            d_tag TEXT NOT NULL,
            author_npub TEXT NOT NULL,
            author_pubkey TEXT NOT NULL,
            kind INTEGER NOT NULL,
            title TEXT NOT NULL,
            summary TEXT NOT NULL,
            start_unix INTEGER,
            end_unix INTEGER,
            start_date TEXT,
            end_date TEXT,
            start_tzid TEXT NOT NULL DEFAULT 'UTC',
            place TEXT NOT NULL DEFAULT 'online',
            online_link TEXT,
            region_code TEXT,
            tags_json TEXT NOT NULL DEFAULT '[]',
            status TEXT NOT NULL DEFAULT 'active',
            expires_at INTEGER NOT NULL,
            squad_id TEXT NOT NULL,
            squad_name TEXT,
            squad_icon_url TEXT,
            mls_group_id TEXT,
            mls_event_id TEXT,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            cancelled INTEGER NOT NULL DEFAULT 0
        );
        CREATE UNIQUE INDEX IF NOT EXISTS idx_commons_public_events_d
            ON commons_public_events(author_pubkey, d_tag);
        CREATE TABLE IF NOT EXISTS commons_public_event_rsvps (
            event_id TEXT NOT NULL,
            requester_npub TEXT NOT NULL,
            requester_pubkey TEXT NOT NULL,
            status TEXT NOT NULL,
            approval TEXT NOT NULL DEFAULT 'pending',
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            PRIMARY KEY (event_id, requester_npub)
        );
        "#,
    )
    .map_err(|e| e.to_string())
}

fn tags_json(tags: &[String]) -> String {
    serde_json::to_string(tags).unwrap_or_else(|_| "[]".into())
}

fn parse_tags_json(raw: &str) -> Vec<String> {
    serde_json::from_str(raw).unwrap_or_default()
}

fn rsvp_counts(
    conn: &rusqlite::Connection,
    event_id: &str,
) -> Result<(u32, u32, u32), String> {
    let mut stmt = conn
        .prepare(
            "SELECT status, COUNT(*) FROM commons_public_event_rsvps WHERE event_id = ?1 GROUP BY status",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![event_id], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))
        })
        .map_err(|e| e.to_string())?;
    let mut accepted = 0u32;
    let mut tentative = 0u32;
    let mut declined = 0u32;
    for row in rows {
        let (status, count) = row.map_err(|e| e.to_string())?;
        let n = count.max(0) as u32;
        match status.as_str() {
            "accepted" => accepted = n,
            "tentative" => tentative = n,
            "declined" => declined = n,
            _ => {}
        }
    }
    Ok((accepted, tentative, declined))
}

fn my_rsvp(
    conn: &rusqlite::Connection,
    event_id: &str,
    npub: Option<&str>,
) -> Result<Option<String>, String> {
    let Some(npub) = npub.filter(|s| !s.is_empty()) else {
        return Ok(None);
    };
    conn.query_row(
        "SELECT status FROM commons_public_event_rsvps WHERE event_id = ?1 AND requester_npub = ?2",
        params![event_id, npub],
        |r| r.get::<_, String>(0),
    )
    .optional()
    .map_err(|e| e.to_string())
}

fn row_to_dto(
    conn: &rusqlite::Connection,
    row: &rusqlite::Row<'_>,
    my_npub: Option<&str>,
) -> Result<CommonsPublicEventDto, rusqlite::Error> {
    let event_id: String = row.get(0)?;
    let tags_raw: String = row.get(15)?;
    let cancelled: i64 = row.get(25)?;
    let (accepted, tentative, declined) = rsvp_counts(conn, &event_id).unwrap_or((0, 0, 0));
    let mine = my_rsvp(conn, &event_id, my_npub).ok().flatten();
    Ok(CommonsPublicEventDto {
        event_id,
        d_tag: row.get(1)?,
        author_npub: row.get(2)?,
        author_pubkey: row.get(3)?,
        kind: row.get::<_, i64>(4)? as u16,
        title: row.get(5)?,
        summary: row.get(6)?,
        start_unix: row.get(7)?,
        end_unix: row.get(8)?,
        start_date: row.get(9)?,
        end_date: row.get(10)?,
        start_tzid: row.get(11)?,
        place: row.get(12)?,
        online_link: row.get(13)?,
        region_code: row.get(14)?,
        tags: parse_tags_json(&tags_raw),
        status: row.get(16)?,
        expires_at: row.get(17)?,
        squad_id: row.get(18)?,
        squad_name: row.get(19)?,
        squad_icon_url: row.get(20)?,
        mls_group_id: row.get(21)?,
        mls_event_id: row.get(22)?,
        created_at: row.get(23)?,
        updated_at: row.get(24)?,
        cancelled: cancelled != 0,
        rsvp_accepted: accepted,
        rsvp_tentative: tentative,
        rsvp_declined: declined,
        my_rsvp: mine,
    })
}

const SELECT_COLS: &str = r#"
    event_id, d_tag, author_npub, author_pubkey, kind, title, summary,
    start_unix, end_unix, start_date, end_date, start_tzid, place, online_link,
    region_code, tags_json, status, expires_at, squad_id, squad_name, squad_icon_url,
    mls_group_id, mls_event_id, created_at, updated_at, cancelled
"#;

fn upsert_event(
    conn: &rusqlite::Connection,
    dto: &CommonsPublicEventDto,
    author_pubkey: &str,
) -> Result<(), String> {
    ensure_tables(conn)?;
    conn.execute("BEGIN IMMEDIATE", [])
        .map_err(|e| e.to_string())?;
    let upsert_result = (|| -> Result<(), String> {
        let prior_id: Option<String> = conn
            .query_row(
                "SELECT event_id FROM commons_public_events WHERE author_pubkey = ?1 AND d_tag = ?2",
                params![author_pubkey, dto.d_tag],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        if let Some(ref old_id) = prior_id {
            if old_id != &dto.event_id {
                conn.execute(
                    "UPDATE commons_public_event_rsvps SET event_id = ?1 WHERE event_id = ?2",
                    params![dto.event_id, old_id],
                )
                .map_err(|e| e.to_string())?;
            }
        }
        conn.execute(
        r#"INSERT INTO commons_public_events (
            event_id, d_tag, author_npub, author_pubkey, kind, title, summary,
            start_unix, end_unix, start_date, end_date, start_tzid, place, online_link,
            region_code, tags_json, status, expires_at, squad_id, squad_name, squad_icon_url,
            mls_group_id, mls_event_id, created_at, updated_at, cancelled
        ) VALUES (
            ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23,?24,?25,?26
        )
        ON CONFLICT(author_pubkey, d_tag) DO UPDATE SET
            event_id=excluded.event_id,
            author_npub=excluded.author_npub,
            kind=excluded.kind,
            title=excluded.title, summary=excluded.summary,
            start_unix=excluded.start_unix, end_unix=excluded.end_unix,
            start_date=excluded.start_date, end_date=excluded.end_date,
            start_tzid=excluded.start_tzid, place=excluded.place, online_link=excluded.online_link,
            region_code=excluded.region_code, tags_json=excluded.tags_json, status=excluded.status,
            expires_at=excluded.expires_at, squad_id=excluded.squad_id,
            squad_name=excluded.squad_name, squad_icon_url=excluded.squad_icon_url,
            mls_group_id=excluded.mls_group_id, mls_event_id=excluded.mls_event_id,
            updated_at=excluded.updated_at, cancelled=excluded.cancelled
        WHERE excluded.updated_at >= commons_public_events.updated_at"#,
        params![
            dto.event_id,
            dto.d_tag,
            dto.author_npub,
            author_pubkey,
            dto.kind as i64,
            dto.title,
            dto.summary,
            dto.start_unix,
            dto.end_unix,
            dto.start_date,
            dto.end_date,
            dto.start_tzid,
            dto.place,
            dto.online_link,
            dto.region_code,
            tags_json(&dto.tags),
            dto.status,
            dto.expires_at,
            dto.squad_id,
            dto.squad_name,
            dto.squad_icon_url,
            dto.mls_group_id,
            dto.mls_event_id,
            dto.created_at,
            dto.updated_at,
            if dto.cancelled { 1 } else { 0 },
        ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    })();
    match upsert_result {
        Ok(()) => {
            conn.execute("COMMIT", [])
                .map_err(|e| e.to_string())?;
        }
        Err(e) => {
            let _ = conn.execute("ROLLBACK", []);
            return Err(e);
        }
    }
    Ok(())
}

fn list_cached(
    conn: &rusqlite::Connection,
    limit: usize,
    my_npub: Option<&str>,
) -> Result<Vec<CommonsPublicEventDto>, String> {
    ensure_tables(conn)?;
    let now = unix_now_secs();
    let mut out = Vec::new();
    {
        let mut stmt = conn
            .prepare(&format!(
                "SELECT {SELECT_COLS} FROM commons_public_events
                 WHERE cancelled = 0 AND expires_at > ?1 AND status != 'cancelled'
                 ORDER BY COALESCE(start_unix, 0) ASC, created_at ASC
                 LIMIT ?2"
            ))
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![now, limit as i64], |r| row_to_dto(conn, r, my_npub))
            .map_err(|e| e.to_string())?;
        for row in rows {
            out.push(row.map_err(|e| e.to_string())?);
        }
    }
    Ok(out)
}

fn parse_public_event(event: &Event) -> Option<(CommonsPublicEventDto, String)> {
    let kind = event.kind.as_u16();
    if kind != KIND_ALL_DAY && kind != KIND_TIMED {
        return None;
    }
    let has_label = event.tags.iter().any(|t| {
        nostr_tags::is_uppercase_letter(t, Alphabet::L) && t.content() == Some(COMMONS_LABEL)
    });
    if !has_label {
        return None;
    }
    let d_tag = event.tags.iter().find_map(|t| {
        if nostr_tags::is_letter(t, Alphabet::D) {
            t.content().map(|s| s.to_string())
        } else {
            None
        }
    })?;
    if !d_tag.starts_with(COMMONS_EVENT_D_PREFIX) {
        return None;
    }
    let title = nostr_tags::custom_content(&event.tags, "title")
        .unwrap_or("")
        .to_string();
    if title.is_empty() {
        return None;
    }
    let summary = nostr_tags::custom_content(&event.tags, "summary")
        .unwrap_or("")
        .to_string();
    let status = nostr_tags::custom_content(&event.tags, "status")
        .unwrap_or("active")
        .to_string();
    let cancelled = status == "cancelled";
    let expires_at = nostr_tags::find_expiration(&event.tags)
        .and_then(|t| t.content())
        .and_then(|s| s.parse().ok())
        .unwrap_or(0);
    let start_tzid = nostr_tags::custom_content(&event.tags, "start_tzid")
        .unwrap_or("UTC")
        .to_string();
    let start_raw = nostr_tags::custom_content(&event.tags, "start")
        .unwrap_or("")
        .to_string();
    let end_raw = nostr_tags::custom_content(&event.tags, "end").map(|s| s.to_string());
    let (start_unix, end_unix, start_date, end_date) = if kind == KIND_ALL_DAY {
        (None, None, Some(start_raw), end_raw)
    } else {
        (
            start_raw.parse().ok(),
            end_raw.and_then(|s| s.parse().ok()),
            None,
            None,
        )
    };
    let location = nostr_tags::custom_content(&event.tags, "location").unwrap_or("");
    let (place, online_link) = if location == ADDRESS_AFTER_APPROVAL {
        ("offline".to_string(), None)
    } else if location.starts_with("http://") || location.starts_with("https://") {
        ("online".to_string(), Some(location.to_string()))
    } else if location.is_empty() {
        ("online".to_string(), None)
    } else {
        // Unknown location text — treat as online without leaking into street fields.
        ("online".to_string(), None)
    };
    let tags: Vec<String> = event
        .tags
        .iter()
        .filter(|t| nostr_tags::is_letter(t, Alphabet::T))
        .filter_map(|t| t.content().map(|s| s.to_string()))
        .collect();
    let region_code = crate::commons_regions::leaf_region_code(&event.tags);

    let parts: Vec<&str> = d_tag
        .trim_start_matches(COMMONS_EVENT_D_PREFIX)
        .splitn(2, '/')
        .collect();
    let (mls_group_id, mls_event_id) = if parts.len() == 2 {
        (Some(parts[0].to_string()), Some(parts[1].to_string()))
    } else {
        (None, None)
    };

    let author_npub = event.pubkey.to_bech32().ok()?;
    let created = event.created_at.as_secs() as i64;
    let dto = CommonsPublicEventDto {
        event_id: event.id.to_hex(),
        d_tag: d_tag.clone(),
        author_npub,
        author_pubkey: event.pubkey.to_hex(),
        kind,
        title,
        summary,
        start_unix,
        end_unix,
        start_date,
        end_date,
        start_tzid,
        place,
        online_link,
        region_code,
        tags,
        status: if cancelled {
            "cancelled".into()
        } else {
            "active".into()
        },
        expires_at,
        squad_id: mls_group_id.clone().unwrap_or_default(),
        squad_name: None,
        squad_icon_url: None,
        mls_group_id,
        mls_event_id,
        created_at: created,
        updated_at: created,
        cancelled,
        rsvp_accepted: 0,
        rsvp_tentative: 0,
        rsvp_declined: 0,
        my_rsvp: None,
    };
    Some((dto, event.pubkey.to_hex()))
}

async fn current_user_npub() -> Result<String, String> {
    let client = get_nostr_client().map_err(|_| "Nostr client not initialized".to_string())?;
    let signer = client.signer().await.map_err(|e| e.to_string())?;
    let pk = signer.get_public_key().await.map_err(|e| e.to_string())?;
    pk.to_bech32().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn commons_publish_public_event<R: Runtime>(
    handle: AppHandle<R>,
    input: CommonsPublishPublicEventInput,
) -> Result<CommonsPublicEventDto, String> {
    publish_or_update(&handle, input, false).await
}

#[tauri::command]
pub async fn commons_update_public_event<R: Runtime>(
    handle: AppHandle<R>,
    input: CommonsPublishPublicEventInput,
) -> Result<CommonsPublicEventDto, String> {
    publish_or_update(&handle, input, true).await
}

async fn publish_or_update<R: Runtime>(
    handle: &AppHandle<R>,
    input: CommonsPublishPublicEventInput,
    _is_update: bool,
) -> Result<CommonsPublicEventDto, String> {
    let squad_id = input.squad_id.trim().to_string();
    if squad_id.is_empty() {
        return Err("squadId is required".into());
    }
    let mls_group_id = input.mls_group_id.trim().to_string();
    let mls_event_id = input.mls_event_id.trim().to_string();
    if mls_group_id.is_empty() || mls_event_id.is_empty() {
        return Err("mlsGroupId and mlsEventId are required".into());
    }

    let (inbox_keys, inbox_npub) =
        crate::join_inbox::inbox_keys_for_holder(handle, &squad_id).await?;
    let d_tag = public_event_d_tag(&mls_group_id, &mls_event_id);
    let expires_at = compute_expires_at(&input)?;
    let builder = public_event_builder(&input, &d_tag, expires_at, false)?;
    let event = crate::nostr_sign::sign_with(builder, &inbox_keys)?;

    let client = get_nostr_client().map_err(|_| "Nostr client not initialized".to_string())?;
    send_commons_event(&client, &event, "public event").await?;

    let now = unix_now_secs();
    let region = normalize_optional_region(input.region_code.as_deref())?;
    let tags = normalize_tags(&input.tags)?;
    let kind = if input.all_day { KIND_ALL_DAY } else { KIND_TIMED };
    let online_link = if input.place.trim() == "online" {
        input
            .online_link
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
    } else {
        None
    };

    let dto = CommonsPublicEventDto {
        event_id: event.id.to_hex(),
        d_tag,
        author_npub: inbox_npub,
        author_pubkey: event.pubkey.to_hex(),
        kind,
        title: input.title.trim().to_string(),
        summary: input.summary.trim().to_string(),
        start_unix: input.start_unix,
        end_unix: input.end_unix,
        start_date: input.start_date.clone(),
        end_date: input.end_date.clone(),
        start_tzid: input.start_tzid.trim().to_string(),
        place: input.place.trim().to_string(),
        online_link,
        region_code: region,
        tags,
        status: "active".into(),
        expires_at,
        squad_id,
        squad_name: Some(input.squad_name.trim().to_string()),
        squad_icon_url: input.squad_icon_url.clone(),
        mls_group_id: Some(mls_group_id),
        mls_event_id: Some(mls_event_id),
        created_at: now,
        updated_at: now,
        cancelled: false,
        rsvp_accepted: 0,
        rsvp_tentative: 0,
        rsvp_declined: 0,
        my_rsvp: None,
    };

    let conn = crate::account_manager::get_db_connection(handle)?;
    upsert_event(&conn, &dto, &event.pubkey.to_hex())?;
    crate::account_manager::return_db_connection(conn);
    let _ = handle.emit("commons_events_changed", ());
    Ok(dto)
}

#[tauri::command]
pub async fn commons_cancel_public_event<R: Runtime>(
    handle: AppHandle<R>,
    squad_id: String,
    mls_group_id: String,
    mls_event_id: String,
) -> Result<(), String> {
    let squad_id = squad_id.trim();
    let mls_group_id = mls_group_id.trim();
    let mls_event_id = mls_event_id.trim();
    if squad_id.is_empty() || mls_group_id.is_empty() || mls_event_id.is_empty() {
        return Err("squadId, mlsGroupId, and mlsEventId are required".into());
    }
    let d_tag = public_event_d_tag(mls_group_id, mls_event_id);
    let (inbox_keys, _) = crate::join_inbox::inbox_keys_for_holder(&handle, squad_id).await?;

    let conn = crate::account_manager::get_db_connection(&handle)?;
    ensure_tables(&conn)?;
    let row: Option<(String, i64)> = conn
        .query_row(
            "SELECT event_id, kind FROM commons_public_events WHERE d_tag = ?1 AND author_pubkey = ?2 ORDER BY updated_at DESC LIMIT 1",
            params![d_tag, inbox_keys.public_key().to_hex()],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    crate::account_manager::return_db_connection(conn);

    let Some((event_id_hex, kind_u16)) = row else {
        return Ok(());
    };
    let event_id = EventId::from_hex(&event_id_hex).map_err(|e| e.to_string())?;
    let kind = Kind::from_u16(kind_u16 as u16);
    let coord = Coordinate::new(kind, inbox_keys.public_key()).identifier(&d_tag);
    let del = crate::nostr_sign::sign_with(cancel_deletion_builder(event_id, coord, kind), &inbox_keys)?;

    let client = get_nostr_client().map_err(|_| "Nostr client not initialized".to_string())?;
    send_commons_event(&client, &del, "cancellation").await?;

    let conn = crate::account_manager::get_db_connection(&handle)?;
    conn.execute(
        "UPDATE commons_public_events SET cancelled = 1, status = 'cancelled', updated_at = ?1 WHERE event_id = ?2",
        params![unix_now_secs(), event_id_hex],
    )
    .map_err(|e| e.to_string())?;
    crate::account_manager::return_db_connection(conn);
    let _ = handle.emit("commons_events_changed", ());
    Ok(())
}

#[tauri::command]
pub async fn commons_list_cached_public_events<R: Runtime>(
    handle: AppHandle<R>,
    limit: Option<u32>,
) -> Result<Vec<CommonsPublicEventDto>, String> {
    let my = current_user_npub().await.ok();
    let conn = crate::account_manager::get_db_connection(&handle)?;
    let out = list_cached(&conn, limit.unwrap_or(100) as usize, my.as_deref())?;
    crate::account_manager::return_db_connection(conn);
    Ok(out)
}

#[tauri::command]
pub async fn commons_fetch_public_events<R: Runtime>(
    handle: AppHandle<R>,
    limit: Option<u32>,
) -> Result<Vec<CommonsPublicEventDto>, String> {
    let client = get_nostr_client().map_err(|_| "Nostr client not initialized".to_string())?;
    ensure_commons_relays_in_pool(&client).await;
    let urls = crate::trusted_relays::commons_relays();
    let since = Timestamp::from_secs(
        unix_now_secs().saturating_sub(FETCH_LOOKBACK_SECS as i64) as u64,
    );
    let filter = Filter::new()
        .kinds([kind_all_day(), kind_timed()])
        .custom_tag(SingleLetterTag::uppercase(Alphabet::L), COMMONS_LABEL)
        .since(since)
        .limit(limit.unwrap_or(100) as usize);

    if let Ok(events) = client.fetch_events_from(urls, filter, std::time::Duration::from_secs(12)).await {
        let conn = crate::account_manager::get_db_connection(&handle)?;
        ensure_tables(&conn)?;
        for event in events.into_iter() {
            if let Some((mut dto, pubkey_hex)) = parse_public_event(&event) {
                // Preserve squad metadata from prior local publish when present.
                if let Ok(Some((name, icon, sid))) = conn
                    .query_row(
                        "SELECT squad_name, squad_icon_url, squad_id FROM commons_public_events WHERE d_tag = ?1 LIMIT 1",
                        params![dto.d_tag],
                        |r| {
                            Ok((
                                r.get::<_, Option<String>>(0)?,
                                r.get::<_, Option<String>>(1)?,
                                r.get::<_, String>(2)?,
                            ))
                        },
                    )
                    .optional()
                {
                    dto.squad_name = name;
                    dto.squad_icon_url = icon;
                    if dto.squad_id.is_empty() {
                        dto.squad_id = sid;
                    }
                }
                let _ = upsert_event(&conn, &dto, &pubkey_hex);
            }
        }
        let owned_ids = owned_event_ids(&conn).unwrap_or_default();
        crate::account_manager::return_db_connection(conn);
        let _ = ingest_owned_rsvps_from_relays(&handle, &owned_ids).await;
        let _ = handle.emit("commons_events_changed", ());
    }

    commons_list_cached_public_events(handle, limit).await
}

#[tauri::command]
pub async fn commons_publish_public_event_rsvp(
    event_id: String,
    d_tag: String,
    author_pubkey_hex: String,
    kind: u16,
    status: String,
) -> Result<(), String> {
    let status = status.trim();
    if !matches!(status, "accepted" | "declined" | "tentative") {
        return Err("status must be accepted, declined, or tentative".into());
    }
    let client = get_nostr_client().map_err(|_| "Nostr client not initialized".to_string())?;
    let host_pk = PublicKey::from_hex(author_pubkey_hex.trim()).map_err(|e| e.to_string())?;
    let kind = Kind::from_u16(kind);
    let coord = Coordinate::new(kind, host_pk).identifier(d_tag.trim());
    let builder = EventBuilder::new(kind_rsvp(), "")
        .tag(nostr_tags::a_tag(coord))
        .tag(nostr_tags::custom_tag("status", [status]))
        .tag(nostr_tags::e_tag([event_id.trim()]))
        .tag(nostr_tags::custom_tag("client", [COMMONS_CLIENT_TAG]));
    let event = client
        .sign_event_builder(builder)
        .await
        .map_err(|e| e.to_string())?;
    send_commons_event(&client, &event, "rsvp").await
}

#[tauri::command]
pub async fn commons_record_public_event_rsvp<R: Runtime>(
    handle: AppHandle<R>,
    event_id: String,
    status: String,
) -> Result<(), String> {
    let status = status.trim().to_string();
    if !matches!(status.as_str(), "accepted" | "declined" | "tentative") {
        return Err("status must be accepted, declined, or tentative".into());
    }
    let my_npub = current_user_npub().await?;
    let client = get_nostr_client().map_err(|_| "Nostr client not initialized".to_string())?;
    let signer = client.signer().await.map_err(|e| e.to_string())?;
    let pk = signer.get_public_key().await.map_err(|e| e.to_string())?;
    let now = unix_now_secs();

    let conn = crate::account_manager::get_db_connection(&handle)?;
    ensure_tables(&conn)?;

    // Rate limit: one status change per event per day.
    if let Ok(Some(updated_at)) = conn
        .query_row(
            "SELECT updated_at FROM commons_public_event_rsvps WHERE event_id = ?1 AND requester_npub = ?2",
            params![event_id, my_npub],
            |r| r.get::<_, i64>(0),
        )
        .optional()
    {
        if now - updated_at < RSVP_COOLDOWN_SECS {
            crate::account_manager::return_db_connection(conn);
            return Err("RSVP updated recently".into());
        }
    }

    conn.execute(
        r#"INSERT INTO commons_public_event_rsvps (
            event_id, requester_npub, requester_pubkey, status, approval, created_at, updated_at
        ) VALUES (?1, ?2, ?3, ?4, 'pending', ?5, ?5)
        ON CONFLICT(event_id, requester_npub) DO UPDATE SET
            status=excluded.status, updated_at=excluded.updated_at,
            approval=CASE WHEN excluded.status = 'accepted' THEN 'pending' ELSE commons_public_event_rsvps.approval END
        "#,
        params![event_id, my_npub, pk.to_hex(), status, now],
    )
    .map_err(|e| e.to_string())?;
    crate::account_manager::return_db_connection(conn);
    let _ = handle.emit("commons_events_changed", ());
    Ok(())
}

/// Upsert an RSVP only when `event_id` is a public event we authored (Join inbox).
pub fn upsert_owned_rsvp(
    conn: &rusqlite::Connection,
    event_id: &str,
    requester_npub: &str,
    requester_pubkey: &str,
    status: &str,
    now: i64,
) -> Result<bool, String> {
    if !matches!(status, "accepted" | "declined" | "tentative") {
        return Ok(false);
    }
    let owned: bool = conn
        .query_row(
            r#"SELECT 1 FROM commons_public_events e
               INNER JOIN join_inbox_secret s ON s.parent_id = e.squad_id
               INNER JOIN join_inbox_meta m ON m.parent_id = e.squad_id
               WHERE e.event_id = ?1 AND e.author_npub = m.inbox_npub
               LIMIT 1"#,
            params![event_id],
            |_| Ok(true),
        )
        .optional()
        .map_err(|e| e.to_string())?
        .unwrap_or(false);
    if !owned {
        return Ok(false);
    }

    if let Ok(Some(updated_at)) = conn
        .query_row(
            "SELECT updated_at FROM commons_public_event_rsvps WHERE event_id = ?1 AND requester_npub = ?2",
            params![event_id, requester_npub],
            |r| r.get::<_, i64>(0),
        )
        .optional()
    {
        if now - updated_at < RSVP_COOLDOWN_SECS {
            return Ok(true);
        }
    }

    conn.execute(
        r#"INSERT INTO commons_public_event_rsvps (
            event_id, requester_npub, requester_pubkey, status, approval, created_at, updated_at
        ) VALUES (?1, ?2, ?3, ?4, 'pending', ?5, ?5)
        ON CONFLICT(event_id, requester_npub) DO UPDATE SET
            status=excluded.status, updated_at=excluded.updated_at,
            approval=CASE WHEN excluded.status = 'accepted' THEN
                CASE WHEN commons_public_event_rsvps.approval IN ('approved','rejected')
                    THEN commons_public_event_rsvps.approval ELSE 'pending' END
                ELSE commons_public_event_rsvps.approval END
        "#,
        params![event_id, requester_npub, requester_pubkey, status, now],
    )
    .map_err(|e| e.to_string())?;
    Ok(true)
}

fn parse_rsvp_event(event: &Event) -> Option<(String, String, String, String)> {
    if event.kind.as_u16() != KIND_RSVP {
        return None;
    }
    let status = nostr_tags::custom_content(&event.tags, "status")?.to_string();
    if !matches!(status.as_str(), "accepted" | "declined" | "tentative") {
        return None;
    }
    let event_id = event.tags.iter().find_map(|t| {
        if nostr_tags::is_letter(t, Alphabet::E) {
            t.content().map(|s| s.to_string())
        } else {
            None
        }
    })?;
    let requester_npub = event.pubkey.to_bech32().ok()?;
    Some((event_id, requester_npub, event.pubkey.to_hex(), status))
}

async fn ingest_owned_rsvps_from_relays<R: Runtime>(
    handle: &AppHandle<R>,
    event_ids: &[String],
) -> Result<(), String> {
    if event_ids.is_empty() {
        return Ok(());
    }
    let client = get_nostr_client().map_err(|_| "Nostr client not initialized".to_string())?;
    ensure_commons_relays_in_pool(&client).await;
    let urls = crate::trusted_relays::commons_relays();
    let since = Timestamp::from_secs(
        unix_now_secs().saturating_sub(FETCH_LOOKBACK_SECS as i64) as u64,
    );
    let eids: Vec<EventId> = event_ids
        .iter()
        .filter_map(|id| EventId::from_hex(id.trim()).ok())
        .collect();
    if eids.is_empty() {
        return Ok(());
    }
    let filter = Filter::new()
        .kind(kind_rsvp())
        .events(eids)
        .since(since)
        .limit(500);
    let Ok(events) = client
        .fetch_events_from(urls, filter, std::time::Duration::from_secs(12))
        .await
    else {
        return Ok(());
    };
    let conn = crate::account_manager::get_db_connection(handle)?;
    ensure_tables(&conn)?;
    let now = unix_now_secs();
    for event in events {
        if let Some((eid, npub, pk, status)) = parse_rsvp_event(&event) {
            let _ = upsert_owned_rsvp(&conn, &eid, &npub, &pk, &status, now);
        }
    }
    crate::account_manager::return_db_connection(conn);
    Ok(())
}

fn owned_event_ids(conn: &rusqlite::Connection) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare(
            r#"SELECT e.event_id FROM commons_public_events e
               INNER JOIN join_inbox_secret s ON s.parent_id = e.squad_id
               INNER JOIN join_inbox_meta m ON m.parent_id = e.squad_id
               WHERE e.cancelled = 0 AND e.author_npub = m.inbox_npub"#,
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

#[tauri::command]
pub async fn commons_list_public_event_rsvps<R: Runtime>(
    handle: AppHandle<R>,
    event_id: String,
) -> Result<Vec<CommonsPublicEventRsvpDto>, String> {
    let _ = ingest_owned_rsvps_from_relays(&handle, &[event_id.clone()]).await;
    let conn = crate::account_manager::get_db_connection(&handle)?;
    ensure_tables(&conn)?;
    let out = {
        let mut stmt = conn
            .prepare(
                "SELECT event_id, requester_npub, status, approval, created_at, updated_at
                 FROM commons_public_event_rsvps WHERE event_id = ?1 ORDER BY created_at ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![event_id], |r| {
                Ok(CommonsPublicEventRsvpDto {
                    event_id: r.get(0)?,
                    requester_npub: r.get(1)?,
                    status: r.get(2)?,
                    approval: r.get(3)?,
                    created_at: r.get(4)?,
                    updated_at: r.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row.map_err(|e| e.to_string())?);
        }
        out
    };
    crate::account_manager::return_db_connection(conn);
    Ok(out)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommonsApproveRsvpResult {
    pub requester_npub: String,
    pub address: String,
}

fn public_event_place(
    conn: &rusqlite::Connection,
    event_id: &str,
) -> Result<Option<(String, String, String)>, String> {
    conn.query_row(
        "SELECT mls_event_id, place, squad_id FROM commons_public_events WHERE event_id = ?1",
        params![event_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )
    .optional()
    .map_err(|e| e.to_string())
}

fn member_street_address(conn: &rusqlite::Connection, mls_event_id: &str) -> Result<String, String> {
    conn.query_row(
        "SELECT location FROM squad_events WHERE id = ?1",
        params![mls_event_id],
        |r| r.get::<_, String>(0),
    )
    .optional()
    .map_err(|e| e.to_string())?
    .filter(|s| !s.trim().is_empty())
    .ok_or_else(|| "Member address not available".to_string())
}

#[tauri::command]
pub async fn commons_public_event_member_address<R: Runtime>(
    handle: AppHandle<R>,
    event_id: String,
) -> Result<String, String> {
    let conn = crate::account_manager::get_db_connection(&handle)?;
    ensure_tables(&conn)?;
    let row = public_event_place(&conn, event_id.trim())?;
    crate::account_manager::return_db_connection(conn);
    let Some((mls_event_id, place, squad_id)) = row else {
        return Err("Public event not found".into());
    };
    if place != "offline" {
        return Err("Member address not available".into());
    }
    let _ = crate::join_inbox::inbox_keys_for_holder(&handle, &squad_id).await?;
    let conn = crate::account_manager::get_db_connection(&handle)?;
    let address = member_street_address(&conn, &mls_event_id);
    crate::account_manager::return_db_connection(conn);
    address
}

#[tauri::command]
pub async fn commons_approve_public_event_rsvp<R: Runtime>(
    handle: AppHandle<R>,
    event_id: String,
    requester_npub: String,
    approve: bool,
) -> Result<CommonsApproveRsvpResult, String> {
    let conn = crate::account_manager::get_db_connection(&handle)?;
    ensure_tables(&conn)?;
    let mls = public_event_place(&conn, event_id.trim())?;
    crate::account_manager::return_db_connection(conn);
    let Some((mls_event_id, place, squad_id)) = mls else {
        return Err("Public event not found".into());
    };

    let _ = crate::join_inbox::inbox_keys_for_holder(&handle, &squad_id).await?;

    let address = if place == "offline" && approve {
        let conn = crate::account_manager::get_db_connection(&handle)?;
        let address = member_street_address(&conn, &mls_event_id);
        crate::account_manager::return_db_connection(conn);
        address?
    } else {
        String::new()
    };

    let conn = crate::account_manager::get_db_connection(&handle)?;

    let approval = if approve { "approved" } else { "rejected" };
    conn.execute(
        "UPDATE commons_public_event_rsvps SET approval = ?1, updated_at = ?2 WHERE event_id = ?3 AND requester_npub = ?4",
        params![approval, unix_now_secs(), event_id, requester_npub],
    )
    .map_err(|e| e.to_string())?;
    crate::account_manager::return_db_connection(conn);
    let _ = handle.emit("commons_events_changed", ());
    Ok(CommonsApproveRsvpResult {
        requester_npub,
        address,
    })
}

#[tauri::command]
pub async fn commons_get_public_event_for_mls<R: Runtime>(
    handle: AppHandle<R>,
    mls_group_id: String,
    mls_event_id: String,
) -> Result<Option<CommonsPublicEventDto>, String> {
    let my = current_user_npub().await.ok();
    let conn = crate::account_manager::get_db_connection(&handle)?;
    ensure_tables(&conn)?;
    let dto = conn
        .query_row(
            &format!(
                "SELECT {SELECT_COLS} FROM commons_public_events
                 WHERE mls_group_id = ?1 AND mls_event_id = ?2 AND cancelled = 0
                 ORDER BY updated_at DESC LIMIT 1"
            ),
            params![mls_group_id, mls_event_id],
            |r| row_to_dto(&conn, r, my.as_deref()),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    crate::account_manager::return_db_connection(conn);
    Ok(dto)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_input(place: &str) -> CommonsPublishPublicEventInput {
        CommonsPublishPublicEventInput {
            squad_id: "squad1".into(),
            squad_name: "Neo".into(),
            squad_icon_url: None,
            mls_group_id: "announcements-gid".into(),
            mls_event_id: "evt-1".into(),
            title: "Open meetup".into(),
            summary: "Bring a laptop".into(),
            all_day: false,
            start_unix: Some(1_700_000_000),
            end_unix: Some(1_700_003_600),
            start_date: None,
            end_date: None,
            start_tzid: "America/Los_Angeles".into(),
            place: place.into(),
            online_link: if place == "online" {
                Some("https://meet.example/x".into())
            } else {
                None
            },
            region_code: if place == "offline" {
                Some("us-ca-bayarea".into())
            } else {
                None
            },
            tags: vec!["meetup".into()],
        }
    }

    #[test]
    fn d_tag_is_stable() {
        assert_eq!(
            public_event_d_tag("gid", "eid"),
            "pacto-commons/event/gid/eid"
        );
    }

    #[test]
    fn builder_never_embeds_street_address() {
        let input = sample_input("offline");
        let d = public_event_d_tag(&input.mls_group_id, &input.mls_event_id);
        let builder = public_event_builder(&input, &d, 1_700_003_600, false).unwrap();
        let keys = Keys::generate();
        let event = crate::nostr_sign::sign_with(builder, &keys).unwrap();
        let json = event.as_json();
        assert!(!json.contains("123 Main"));
        assert!(json.contains(ADDRESS_AFTER_APPROVAL));
        assert!(!json.contains("\"p\""));
        let loc = nostr_tags::custom_content(&event.tags, "location").unwrap();
        assert_eq!(loc, ADDRESS_AFTER_APPROVAL);
    }

    #[test]
    fn online_builder_allows_https_link() {
        let input = sample_input("online");
        let d = public_event_d_tag(&input.mls_group_id, &input.mls_event_id);
        let builder = public_event_builder(&input, &d, 1_700_003_600, false).unwrap();
        let keys = Keys::generate();
        let event = crate::nostr_sign::sign_with(builder, &keys).unwrap();
        let loc = nostr_tags::custom_content(&event.tags, "location").unwrap();
        assert_eq!(loc, "https://meet.example/x");
    }

    #[test]
    fn online_builder_rejects_non_url() {
        let mut input = sample_input("online");
        input.online_link = Some("123 Main St".into());
        let d = public_event_d_tag(&input.mls_group_id, &input.mls_event_id);
        let err = public_event_builder(&input, &d, 1_700_003_600, false).unwrap_err();
        assert!(err.contains("http"));
    }

    #[test]
    fn offline_requires_region() {
        let mut input = sample_input("offline");
        input.region_code = None;
        let d = public_event_d_tag(&input.mls_group_id, &input.mls_event_id);
        let err = public_event_builder(&input, &d, 1_700_003_600, false).unwrap_err();
        assert!(err.contains("region"));
    }

    fn sample_cached_event(event_id: &str, title: &str, updated_at: i64) -> CommonsPublicEventDto {
        let d_tag = public_event_d_tag("gid", "eid");
        CommonsPublicEventDto {
            event_id: event_id.into(),
            d_tag: d_tag.clone(),
            author_npub: "npub1author".into(),
            author_pubkey: "abc123author".into(),
            kind: KIND_TIMED,
            title: title.into(),
            summary: "summary".into(),
            start_unix: Some(1_700_000_000),
            end_unix: Some(1_700_003_600),
            start_date: None,
            end_date: None,
            start_tzid: "UTC".into(),
            place: "online".into(),
            online_link: None,
            region_code: None,
            tags: vec![],
            status: "active".into(),
            expires_at: 1_800_000_000,
            squad_id: "squad1".into(),
            squad_name: Some("Squad".into()),
            squad_icon_url: None,
            mls_group_id: Some("gid".into()),
            mls_event_id: Some("eid".into()),
            created_at: 1_699_000_000,
            updated_at,
            cancelled: false,
            rsvp_accepted: 0,
            rsvp_tentative: 0,
            rsvp_declined: 0,
            my_rsvp: None,
        }
    }

    #[test]
    fn upsert_same_coordinate_replaces_event_id() {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        ensure_tables(&conn).unwrap();
        let author = "abc123author";
        let first = sample_cached_event("evt-old", "First title", 1_700_000_100);
        upsert_event(&conn, &first, author).unwrap();
        let second = sample_cached_event("evt-new", "Revised title", 1_700_000_200);
        upsert_event(&conn, &second, author).unwrap();

        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM commons_public_events WHERE d_tag = ?1",
                params![first.d_tag],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(count, 1);

        let (event_id, title): (String, String) = conn
            .query_row(
                "SELECT event_id, title FROM commons_public_events WHERE author_pubkey = ?1 AND d_tag = ?2",
                params![author, first.d_tag],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(event_id, "evt-new");
        assert_eq!(title, "Revised title");
    }

    #[test]
    fn upsert_same_coordinate_remaps_rsvps_to_new_event_id() {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        ensure_tables(&conn).unwrap();
        let author = "abc123author";
        let first = sample_cached_event("evt-old", "First title", 1_700_000_100);
        upsert_event(&conn, &first, author).unwrap();
        conn.execute(
            r#"INSERT INTO commons_public_event_rsvps (
                event_id, requester_npub, requester_pubkey, status, approval, created_at, updated_at
            ) VALUES (?1, ?2, ?3, 'accepted', 'pending', 1, 1)"#,
            params!["evt-old", "npub1guest", "guestpk"],
        )
        .unwrap();

        let second = sample_cached_event("evt-new", "Revised title", 1_700_000_200);
        upsert_event(&conn, &second, author).unwrap();

        let rsvp_event_id: String = conn
            .query_row(
                "SELECT event_id FROM commons_public_event_rsvps WHERE requester_npub = ?1",
                params!["npub1guest"],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(rsvp_event_id, "evt-new");
    }

    #[test]
    fn upsert_owned_rsvp_drops_foreign_events() {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        ensure_tables(&conn).unwrap();
        conn.execute_batch(
            r#"
            CREATE TABLE join_inbox_meta (
                parent_id TEXT PRIMARY KEY NOT NULL,
                inbox_npub TEXT NOT NULL,
                holders_json TEXT NOT NULL,
                key_epoch INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE TABLE join_inbox_secret (
                parent_id TEXT PRIMARY KEY NOT NULL,
                key_epoch INTEGER NOT NULL,
                inbox_npub TEXT NOT NULL,
                encrypted_nsec TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            );
            "#,
        )
        .unwrap();
        let accepted = upsert_owned_rsvp(
            &conn,
            "evt-foreign",
            "npub1guest",
            "pkguest",
            "accepted",
            1_700_000_000,
        )
        .unwrap();
        assert!(!accepted);
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM commons_public_event_rsvps", [], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(count, 0);
    }
}
