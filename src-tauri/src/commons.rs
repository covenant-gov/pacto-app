//! Commons discovery broadcasts — public kind 1 + kind **30790** (`pacto-commons/...`).

use futures_util::StreamExt;
use nostr_sdk::prelude::*;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Runtime};
use unicode_normalization::UnicodeNormalization;
use unicode_script::{Script, UnicodeScript};

use crate::get_nostr_client;
use crate::nostr_tags;
use crate::stored_event::event_kind;

/// REMOVE-AFTER-NEXT-RELEASE: legacy addressable kind + flat `d`.
pub const COMMONS_BROADCAST_D_TAG: &str = "pacto_commons_broadcast";
pub const COMMONS_BROADCAST_KIND: u16 = 30790;
pub const COMMONS_BROADCAST_SCHEMA: &str = "pacto.commons.broadcast.v2";
pub const COMMONS_CLIENT_TAG: &str = "pacto";
pub const COMMONS_LABEL: &str = "pacto.commons";
pub const COMMONS_LABEL_VALUE: &str = "broadcast";
pub const COMMONS_SLOT_USER: &str = "user";
pub const COMMONS_SLOT_GENERAL: &str = "general";
pub const COMMONS_D_PREFIX: &str = "pacto-commons/";
pub const COMMONS_FETCH_LOOKBACK_SECS: u64 = 720 * 3600;
const EXPIRY_SKEW_SECS: i64 = 60;
const RETRY_DELAYS_SECS: [u64; 3] = [30, 120, 600];
const RESERVED_TAGS: [&str; 1] = ["new"];
const SOURCE_STRUCTURED: &str = "structured";
const SOURCE_NOTE: &str = "note";
const SOURCE_LEGACY: &str = "legacy";

fn is_reserved_tag(t: &str) -> bool {
    RESERVED_TAGS.contains(&t)
}

fn commons_kind() -> Kind {
    Kind::from_u16(COMMONS_BROADCAST_KIND)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CommonsSquadWire {
    pub id: String,
    pub name: String,
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub icon_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CommonsBroadcastWire {
    pub schema: String,
    pub subject: String,
    pub message: String,
    pub tags: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub audience: Option<String>,
    pub duration_hours: u32,
    pub expires_at: i64,
    pub slot: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub squad: Option<CommonsSquadWire>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cancelled: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub region: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LegacyBroadcastWire {
    schema: String,
    subject: String,
    message: String,
    duration_hours: u32,
    expires_at: i64,
    tags: Vec<String>,
    squad: Option<CommonsSquadWire>,
    audience: Option<String>,
    cancelled: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommonsSquadPublishInput {
    pub id: String,
    pub name: String,
    pub kind: String,
    #[serde(default)]
    pub icon_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommonsPublishBroadcastInput {
    pub subject: String,
    pub message: String,
    pub duration_hours: u32,
    pub tags: Vec<String>,
    #[serde(default)]
    pub audience: Option<String>,
    #[serde(default)]
    pub squad: Option<CommonsSquadPublishInput>,
    #[serde(default)]
    pub slot: Option<String>,
    #[serde(default)]
    pub region_code: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommonsBroadcastDto {
    pub event_id: String,
    pub author_npub: String,
    pub subject: String,
    pub subject_id: String,
    pub message: String,
    pub duration_hours: u32,
    pub expires_at: i64,
    pub tags: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub audience: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub squad_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub squad_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub squad_kind: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub squad_icon_url: Option<String>,
    pub created_at: i64,
    #[serde(default)]
    pub slot: String,
    #[serde(default)]
    pub d_tag: String,
    #[serde(default)]
    pub source: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note_event_id: Option<String>,
    #[serde(default)]
    pub kind: u16,
    #[serde(default)]
    pub relays_accepted: u32,
    #[serde(default)]
    pub relays_total: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub region_code: Option<String>,
}

#[derive(Debug, Clone)]
pub(crate) struct ParsedSlot {
    d_tag: String,
    slot: String,
    subject: String,
    squad_id: Option<String>,
    legacy: bool,
}

fn is_tag_char(c: char) -> bool {
    c == '_' || c.is_alphabetic() || c.is_ascii_digit()
}

fn has_mixed_letter_scripts(s: &str) -> bool {
    let mut found: Option<Script> = None;
    for c in s.chars() {
        if !c.is_alphabetic() {
            continue;
        }
        let script = c.script();
        if script == Script::Common || script == Script::Inherited {
            continue;
        }
        match found {
            None => found = Some(script),
            Some(prev) if prev != script => return true,
            _ => {}
        }
    }
    false
}

pub fn normalize_commons_tag(raw: &str) -> Option<String> {
    let stripped = raw.trim().trim_start_matches('#');
    if stripped.is_empty() {
        return None;
    }
    let t: String = stripped.nfkc().flat_map(char::to_lowercase).collect();
    if t.is_empty() || t.chars().count() > 32 {
        return None;
    }
    if !t.chars().all(is_tag_char) {
        return None;
    }
    if has_mixed_letter_scripts(&t) {
        return None;
    }
    Some(t)
}

pub fn normalize_commons_tags(raw: &[String]) -> Result<Vec<String>, String> {
    if raw.is_empty() {
        return Err("At least one tag is required".into());
    }
    let mut out = Vec::new();
    let mut author_tags = 0usize;
    for item in raw {
        let t = normalize_commons_tag(item).ok_or_else(|| format!("Invalid tag: {item}"))?;
        if out.contains(&t) {
            continue;
        }
        if !is_reserved_tag(&t) {
            author_tags += 1;
            if author_tags > crate::app_config::COMMONS_MAX_TAGS {
                return Err(format!(
                    "At most {} tags allowed",
                    crate::app_config::COMMONS_MAX_TAGS
                ));
            }
        }
        out.push(t);
    }
    if out.is_empty() {
        return Err("At least one tag is required".into());
    }
    Ok(out)
}

fn valid_duration_hours(h: u32) -> bool {
    matches!(h, 24 | 48 | 72 | 168 | 336 | 720)
}

fn valid_audience(a: &str) -> bool {
    a == "new_user" || a == "active_user"
}

pub(crate) fn unix_now_secs() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}

fn normalize_slot_slug(raw: &str) -> Result<String, String> {
    let s = raw.trim().to_lowercase();
    if s.is_empty() {
        return Ok(COMMONS_SLOT_GENERAL.to_string());
    }
    if s.len() > 16
        || !s
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
    {
        return Err("slot must match [a-z0-9_]{1,16}".into());
    }
    Ok(s)
}

pub(crate) fn parse_commons_broadcast_d(d: &str) -> Option<ParsedSlot> {
    if d == COMMONS_BROADCAST_D_TAG {
        return Some(ParsedSlot {
            d_tag: d.to_string(),
            slot: COMMONS_SLOT_GENERAL.to_string(),
            subject: String::new(),
            squad_id: None,
            legacy: true,
        });
    }
    let rest = d.strip_prefix(COMMONS_D_PREFIX)?;
    if rest == COMMONS_SLOT_USER {
        return Some(ParsedSlot {
            d_tag: d.to_string(),
            slot: COMMONS_SLOT_USER.to_string(),
            subject: "user".into(),
            squad_id: None,
            legacy: false,
        });
    }
    let mut parts = rest.split('/');
    if parts.next() != Some("squad") {
        return None;
    }
    let squad_id = parts.next()?.to_string();
    if squad_id.is_empty() || squad_id.contains('/') {
        return None;
    }
    let slot = match parts.next() {
        None => COMMONS_SLOT_GENERAL.to_string(),
        Some(slug) => normalize_slot_slug(slug).ok()?,
    };
    if parts.next().is_some() {
        return None;
    }
    Some(ParsedSlot {
        d_tag: d.to_string(),
        slot,
        subject: "squad".into(),
        squad_id: Some(squad_id),
        legacy: false,
    })
}

pub fn commons_broadcast_d_tag(subject: &str, squad_id: Option<&str>, slot: &str) -> Result<String, String> {
    if subject == "user" {
        if slot != COMMONS_SLOT_USER && slot != COMMONS_SLOT_GENERAL {
            return Err("user broadcasts only use the user slot".into());
        }
        return Ok(format!("{COMMONS_D_PREFIX}{COMMONS_SLOT_USER}"));
    }
    let squad_id = squad_id.ok_or_else(|| "squad id required".to_string())?;
    if squad_id.is_empty() || squad_id.contains('/') {
        return Err("invalid squad id".into());
    }
    if slot == COMMONS_SLOT_GENERAL || slot == COMMONS_SLOT_USER {
        return Ok(format!("{COMMONS_D_PREFIX}squad/{squad_id}"));
    }
    Ok(format!("{COMMONS_D_PREFIX}squad/{squad_id}/{slot}"))
}

pub fn has_commons_broadcast_d_tag(tags: &Tags) -> bool {
    nostr_tags::d_content(tags)
        .and_then(parse_commons_broadcast_d)
        .is_some()
}

pub fn has_commons_client_tag(tags: &Tags) -> bool {
    nostr_tags::custom_content(tags, "client")
        .map(|c| c == COMMONS_CLIENT_TAG)
        .unwrap_or(false)
}

fn has_commons_label(tags: &Tags) -> bool {
    tags.iter().any(|t| {
        nostr_tags::is_uppercase_letter(t, Alphabet::L) && t.content() == Some(COMMONS_LABEL)
    })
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

fn expiration_secs(tags: &Tags) -> Option<i64> {
    nostr_tags::find_expiration(tags)
        .and_then(|t| t.content())
        .and_then(|s| s.parse().ok())
        // REMOVE-AFTER-NEXT-RELEASE
        .or_else(|| {
            nostr_tags::custom_content(tags, "exp")
                .and_then(|s| s.parse().ok())
        })
}

fn author_tags_only(tags: &[String]) -> Vec<String> {
    tags.iter()
        .filter(|t| !is_reserved_tag(t))
        .cloned()
        .collect()
}

pub fn kind1_content(subject: &str, message: &str, tags: &[String]) -> String {
    let hashes: Vec<String> = author_tags_only(tags)
        .into_iter()
        .map(|t| format!("#{t}"))
        .collect();
    if hashes.is_empty() {
        format!("{subject}\n\n{message}")
    } else {
        format!("{subject}\n\n{message}\n\n{}", hashes.join(" "))
    }
}

fn commons_label_tags() -> impl Iterator<Item = Tag> {
    [
        nostr_tags::uppercase_letter_tag(Alphabet::L, [COMMONS_LABEL]),
        nostr_tags::letter_tag(Alphabet::L, [COMMONS_LABEL_VALUE, COMMONS_LABEL]),
    ]
    .into_iter()
}

fn structured_coordinate(pubkey: PublicKey, d_tag: &str) -> Coordinate {
    Coordinate::new(commons_kind(), pubkey).identifier(d_tag)
}

pub fn kind1_event_builder(
    wire: &CommonsBroadcastWire,
    d_tag: &str,
    pubkey: PublicKey,
) -> EventBuilder {
    let mut builder = EventBuilder::new(
        Kind::TextNote,
        kind1_content(&wire.subject, &wire.message, &wire.tags),
    )
    .tag(nostr_tags::custom_tag("subject", [wire.subject.as_str()]))
    .tag(Tag::expiration(Timestamp::from_secs(wire.expires_at as u64)))
    .tag(nostr_tags::a_tag(structured_coordinate(pubkey, d_tag)))
    .tag(nostr_tags::custom_tag("client", [COMMONS_CLIENT_TAG]));
    for tag in commons_label_tags() {
        builder = builder.tag(tag);
    }
    builder = attach_region_labels(builder, wire.region.as_deref());
    for t in author_tags_only(&wire.tags) {
        builder = builder.tag(nostr_tags::letter_tag(Alphabet::T, [t]));
    }
    builder
}

pub fn structured_event_builder(
    wire: &CommonsBroadcastWire,
    content: &str,
    d_tag: &str,
    note_id: EventId,
) -> EventBuilder {
    let mut builder = EventBuilder::new(commons_kind(), content)
        .tag(nostr_tags::d_tag([d_tag]))
        .tag(Tag::expiration(Timestamp::from_secs(wire.expires_at as u64)))
        .tag(nostr_tags::e_tag([note_id.to_hex()]))
        .tag(nostr_tags::custom_tag("client", [COMMONS_CLIENT_TAG]));
    for tag in commons_label_tags() {
        builder = builder.tag(tag);
    }
    builder = attach_region_labels(builder, wire.region.as_deref());
    for t in &wire.tags {
        builder = builder.tag(nostr_tags::letter_tag(Alphabet::T, [t.as_str()]));
    }
    builder
}

pub fn cancel_deletion_builder(note_id: EventId, coord: Coordinate) -> EventBuilder {
    let mut builder = EventBuilder::delete(
        EventDeletionRequest::new()
            .id(note_id)
            .coordinate(coord),
    )
    .tag(nostr_tags::k_tag(Kind::TextNote))
    .tag(nostr_tags::k_tag(commons_kind()));
    for tag in commons_label_tags() {
        builder = builder.tag(tag);
    }
    builder
}

pub fn note_deletion_builder(note_id: EventId) -> EventBuilder {
    let mut builder = EventBuilder::delete(EventDeletionRequest::new().id(note_id))
        .tag(nostr_tags::k_tag(Kind::TextNote));
    for tag in commons_label_tags() {
        builder = builder.tag(tag);
    }
    builder
}

pub fn commons_label_filter(kinds: impl IntoIterator<Item = Kind>) -> Filter {
    Filter::new()
        .kinds(kinds)
        .custom_tag(SingleLetterTag::uppercase(Alphabet::L), COMMONS_LABEL)
}

pub fn commons_live_label_filter() -> Filter {
    commons_label_filter([
        commons_kind(),
        Kind::TextNote,
        Kind::EventDeletion,
    ])
    .limit(0)
}

/// REMOVE-AFTER-NEXT-RELEASE
pub fn commons_legacy_live_filter() -> Filter {
    Filter::new()
        .kind(Kind::ApplicationSpecificData)
        .custom_tag(
            SingleLetterTag::lowercase(Alphabet::D),
            COMMONS_BROADCAST_D_TAG,
        )
        .limit(0)
}

pub fn commons_structured_fetch_filter(since_secs: i64, limit: usize) -> Filter {
    commons_label_filter([commons_kind()])
        .since(Timestamp::from(since_secs as u64))
        .limit(limit)
}

pub fn commons_tag_fetch_filter(
    kinds: impl IntoIterator<Item = Kind>,
    since_secs: i64,
    limit: usize,
    tags: &[String],
) -> Filter {
    commons_label_filter(kinds)
        .hashtags(tags.iter().cloned())
        .since(Timestamp::from(since_secs as u64))
        .limit(limit)
}

pub fn commons_region_fetch_filter(
    kinds: impl IntoIterator<Item = Kind>,
    since_secs: i64,
    limit: usize,
    region_code: &str,
) -> Filter {
    commons_label_filter(kinds)
        .custom_tag(SingleLetterTag::lowercase(Alphabet::L), region_code)
        .since(Timestamp::from(since_secs as u64))
        .limit(limit)
}

pub fn commons_note_fetch_filter(since_secs: i64, limit: usize) -> Filter {
    commons_label_filter([Kind::TextNote])
        .since(Timestamp::from(since_secs as u64))
        .limit(limit)
}

pub fn commons_deletion_fetch_filter(since_secs: i64, limit: usize) -> Filter {
    commons_label_filter([Kind::EventDeletion])
        .since(Timestamp::from(since_secs as u64))
        .limit(limit)
}

/// REMOVE-AFTER-NEXT-RELEASE
pub fn commons_legacy_fetch_filter(since_secs: i64, limit: usize) -> Filter {
    Filter::new()
        .kind(Kind::ApplicationSpecificData)
        .custom_tag(
            SingleLetterTag::lowercase(Alphabet::D),
            COMMONS_BROADCAST_D_TAG,
        )
        .since(Timestamp::from(since_secs as u64))
        .limit(limit)
}

fn subject_id_for(wire: &CommonsBroadcastWire, author_npub: &str) -> String {
    if wire.subject == "squad" {
        wire.squad
            .as_ref()
            .map(|s| s.id.clone())
            .unwrap_or_default()
    } else {
        author_npub.to_string()
    }
}

fn validate_expiry(created: i64, wire: &CommonsBroadcastWire, tags: &Tags) -> bool {
    if wire.expires_at <= unix_now_secs() {
        return false;
    }
    let expected = created + (wire.duration_hours as i64 * 3600);
    if (wire.expires_at - expected).abs() > EXPIRY_SKEW_SECS {
        return false;
    }
    if wire.expires_at > created + (720 * 3600) {
        return false;
    }
    match expiration_secs(tags) {
        Some(exp) if exp == wire.expires_at => true,
        _ => false,
    }
}

fn wire_from_legacy(legacy: LegacyBroadcastWire) -> CommonsBroadcastWire {
    let slot = if legacy.subject == "user" {
        COMMONS_SLOT_USER.into()
    } else {
        COMMONS_SLOT_GENERAL.into()
    };
    CommonsBroadcastWire {
        schema: COMMONS_BROADCAST_SCHEMA.into(),
        subject: legacy.subject,
        message: legacy.message,
        tags: legacy.tags,
        audience: legacy.audience,
        duration_hours: legacy.duration_hours,
        expires_at: legacy.expires_at,
        slot,
        squad: legacy.squad,
        cancelled: legacy.cancelled,
        region: None,
    }
}

struct ParsedBroadcast {
    wire: CommonsBroadcastWire,
    author_npub: String,
    d_tag: String,
    source: &'static str,
    kind: u16,
    note_event_id: Option<String>,
}

fn parse_structured(event: &Event) -> Option<ParsedBroadcast> {
    if event.kind != commons_kind() {
        return None;
    }
    if !has_commons_label(&event.tags) || !has_commons_client_tag(&event.tags) {
        return None;
    }
    let d = nostr_tags::d_content(&event.tags)?;
    let parsed = parse_commons_broadcast_d(d)?;
    if parsed.legacy {
        return None;
    }
    let wire: CommonsBroadcastWire = serde_json::from_str(event.content.trim()).ok()?;
    if wire.schema != COMMONS_BROADCAST_SCHEMA {
        return None;
    }
    finish_parse(event, wire, parsed, SOURCE_STRUCTURED, COMMONS_BROADCAST_KIND)
}

fn parse_legacy_30078(event: &Event) -> Option<ParsedBroadcast> {
    // REMOVE-AFTER-NEXT-RELEASE
    if event.kind.as_u16() != event_kind::APPLICATION_SPECIFIC {
        return None;
    }
    let d = nostr_tags::d_content(&event.tags)?;
    if d != COMMONS_BROADCAST_D_TAG {
        return None;
    }
    if !has_commons_client_tag(&event.tags) {
        return None;
    }
    let legacy: LegacyBroadcastWire = serde_json::from_str(event.content.trim()).ok()?;
    if legacy.schema != "pacto.commons.broadcast.v1" {
        return None;
    }
    let wire = wire_from_legacy(legacy);
    let parsed = parse_commons_broadcast_d(d)?;
    finish_parse(event, wire, parsed, SOURCE_LEGACY, event_kind::APPLICATION_SPECIFIC)
}

fn parse_kind1_fallback(event: &Event) -> Option<ParsedBroadcast> {
    if event.kind != Kind::TextNote {
        return None;
    }
    if !has_commons_label(&event.tags) {
        return None;
    }
    let coord = event.tags.coordinates().next()?.clone();
    if coord.kind != commons_kind() {
        return None;
    }
    let parsed = parse_commons_broadcast_d(&coord.identifier)?;
    let subject = nostr_tags::custom_content(&event.tags, "subject")?.to_string();
    let expires_at = expiration_secs(&event.tags)?;
    if expires_at <= unix_now_secs() {
        return None;
    }
    let created = event.created_at.as_secs() as i64;
    if expires_at > created + (720 * 3600) {
        return None;
    }
    let mut tags = Vec::new();
    for tag in event.tags.iter() {
        if nostr_tags::is_letter(tag, Alphabet::T) {
            if let Some(t) = tag.content() {
                if let Some(n) = normalize_commons_tag(t) {
                    if n != "new" && !tags.contains(&n) {
                        tags.push(n);
                    }
                }
            }
        }
    }
    if tags.is_empty() {
        return None;
    }
    let message = message_from_kind1_content(&event.content);
    if message.trim().is_empty() {
        return None;
    }
    let duration_hours = ((expires_at - created) / 3600) as u32;
    let duration_hours = if valid_duration_hours(duration_hours) {
        duration_hours
    } else {
        24
    };
    let wire = CommonsBroadcastWire {
        schema: COMMONS_BROADCAST_SCHEMA.into(),
        subject: subject.clone(),
        message,
        tags,
        audience: Some("active_user".into()),
        duration_hours,
        expires_at,
        slot: parsed.slot.clone(),
        squad: parsed.squad_id.as_ref().map(|id| CommonsSquadWire {
            id: id.clone(),
            name: String::new(),
            kind: "squad".into(),
            icon_url: None,
        }),
        cancelled: None,
        region: None,
    };
    finish_parse(
        event,
        wire,
        parsed,
        SOURCE_NOTE,
        Kind::TextNote.as_u16(),
    )
}

fn message_from_kind1_content(content: &str) -> String {
    let rest = content.split_once("\n\n").map(|(_, r)| r).unwrap_or(content);
    if let Some((msg, tail)) = rest.rsplit_once("\n\n") {
        if tail.trim_start().starts_with('#') {
            return msg.to_string();
        }
    }
    rest.trim().to_string()
}

fn finish_parse(
    event: &Event,
    mut wire: CommonsBroadcastWire,
    parsed: ParsedSlot,
    source: &'static str,
    kind: u16,
) -> Option<ParsedBroadcast> {
    if wire.subject != "user" && wire.subject != "squad" {
        return None;
    }
    if !parsed.legacy && !parsed.subject.is_empty() && parsed.subject != wire.subject {
        return None;
    }
    if wire.message.trim().is_empty() || !valid_duration_hours(wire.duration_hours) {
        return None;
    }
    let tags = normalize_commons_tags(&wire.tags).ok()?;
    let created = event.created_at.as_secs() as i64;
    if source != SOURCE_NOTE && !validate_expiry(created, &wire, &event.tags) {
        return None;
    }
    if let Some(ref aud) = wire.audience {
        if !valid_audience(aud) {
            return None;
        }
    }
    if wire.subject == "squad" {
        let squad = wire.squad.as_ref()?;
        if squad.id.trim().is_empty() {
            return None;
        }
        if let Some(ref sid) = parsed.squad_id {
            if sid != &squad.id {
                return None;
            }
        }
    } else if wire.squad.is_some() {
        return None;
    }
    if source != SOURCE_NOTE {
        let tag_subject = nostr_tags::custom_content(&event.tags, "subject");
        if tag_subject.is_some() && tag_subject != Some(wire.subject.as_str()) {
            return None;
        }
    }
    wire.tags = tags;
    let from_labels = crate::commons_regions::leaf_region_code(&event.tags);
    let from_json = wire
        .region
        .as_deref()
        .and_then(crate::commons_regions::resolve_region)
        .map(|r| r.code.clone());
    wire.region = from_labels.or(from_json);
    if wire.slot.is_empty() {
        wire.slot = parsed.slot.clone();
    }
    let note_event_id = if source == SOURCE_STRUCTURED {
        nostr_tags::find_e(&event.tags)
            .and_then(|t| t.content())
            .map(|s| s.to_string())
    } else if source == SOURCE_NOTE {
        Some(event.id.to_hex())
    } else {
        None
    };
    let author_npub = event.pubkey.to_bech32().ok()?;
    Some(ParsedBroadcast {
        wire,
        author_npub,
        d_tag: parsed.d_tag,
        source,
        kind,
        note_event_id,
    })
}

pub fn try_parse_broadcast_event(event: &Event) -> Option<(CommonsBroadcastWire, String)> {
    parse_any_broadcast(event).map(|p| (p.wire, p.author_npub))
}

fn parse_any_broadcast(event: &Event) -> Option<ParsedBroadcast> {
    parse_structured(event)
        .or_else(|| parse_kind1_fallback(event))
        .or_else(|| parse_legacy_30078(event))
}

pub fn ensure_commons_broadcasts_table(conn: &rusqlite::Connection) -> Result<(), String> {
    conn.execute_batch(
        r#"CREATE TABLE IF NOT EXISTS commons_broadcasts (
            event_id TEXT PRIMARY KEY NOT NULL,
            author_pubkey TEXT NOT NULL,
            author_npub TEXT NOT NULL,
            subject TEXT NOT NULL,
            subject_id TEXT NOT NULL,
            message TEXT NOT NULL,
            duration_hours INTEGER NOT NULL,
            expires_at INTEGER NOT NULL,
            tags_json TEXT NOT NULL,
            audience TEXT,
            squad_id TEXT,
            squad_name TEXT,
            squad_kind TEXT,
            squad_icon_url TEXT,
            created_at INTEGER NOT NULL,
            content_json TEXT NOT NULL,
            cancelled INTEGER NOT NULL DEFAULT 0,
            kind INTEGER NOT NULL DEFAULT 30790,
            slot TEXT NOT NULL DEFAULT 'general',
            note_event_id TEXT,
            source TEXT NOT NULL DEFAULT 'structured',
            d_tag TEXT NOT NULL DEFAULT ''
        );
        CREATE INDEX IF NOT EXISTS idx_commons_broadcasts_expires ON commons_broadcasts(expires_at);
        CREATE INDEX IF NOT EXISTS idx_commons_broadcasts_subject ON commons_broadcasts(subject_id, created_at);
        CREATE TABLE IF NOT EXISTS commons_deletions (
            target_event_id TEXT NOT NULL,
            coordinate TEXT NOT NULL DEFAULT '',
            deleter_pubkey TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            PRIMARY KEY (target_event_id, deleter_pubkey)
        );
        CREATE TABLE IF NOT EXISTS commons_squad_profiles (
            squad_id TEXT PRIMARY KEY NOT NULL,
            content_hash TEXT NOT NULL,
            updated_at INTEGER NOT NULL
        );"#,
    )
    .map_err(|e| format!("Failed to create commons_broadcasts table: {e}"))?;
    for sql in [
        "ALTER TABLE commons_broadcasts ADD COLUMN kind INTEGER NOT NULL DEFAULT 30790",
        "ALTER TABLE commons_broadcasts ADD COLUMN slot TEXT NOT NULL DEFAULT 'general'",
        "ALTER TABLE commons_broadcasts ADD COLUMN note_event_id TEXT",
        "ALTER TABLE commons_broadcasts ADD COLUMN source TEXT NOT NULL DEFAULT 'legacy'",
        "ALTER TABLE commons_broadcasts ADD COLUMN d_tag TEXT NOT NULL DEFAULT 'pacto_commons_broadcast'",
        "ALTER TABLE commons_broadcasts ADD COLUMN region_code TEXT",
    ] {
        let _ = conn.execute(sql, []);
    }
    Ok(())
}

fn prune_expired_broadcasts(conn: &rusqlite::Connection) -> Result<(), String> {
    let now = unix_now_secs();
    conn.execute(
        "DELETE FROM commons_broadcasts WHERE expires_at <= ?1",
        params![now],
    )
    .map_err(|e| format!("Failed to prune commons broadcasts: {e}"))?;
    Ok(())
}

fn upsert_broadcast_row(
    conn: &rusqlite::Connection,
    event: &Event,
    parsed: &ParsedBroadcast,
) -> Result<(), String> {
    let wire = &parsed.wire;
    let tags_json = serde_json::to_string(&wire.tags).map_err(|e| e.to_string())?;
    let content_json = serde_json::to_string(wire).map_err(|e| e.to_string())?;
    let subject_id = subject_id_for(wire, &parsed.author_npub);
    let (squad_id, squad_name, squad_kind, squad_icon_url) = if let Some(ref s) = wire.squad {
        (
            Some(s.id.clone()),
            Some(s.name.clone()),
            Some(s.kind.clone()),
            s.icon_url.clone(),
        )
    } else {
        (None, None, None, None)
    };
    let cancelled = wire.cancelled.unwrap_or(false)
        || deletion_hides(conn, &event.id.to_hex(), &parsed.d_tag, &event.pubkey.to_hex())?;
    conn.execute(
        r#"INSERT INTO commons_broadcasts (
            event_id, author_pubkey, author_npub, subject, subject_id, message,
            duration_hours, expires_at, tags_json, audience, squad_id, squad_name,
            squad_kind, squad_icon_url, created_at, content_json, cancelled,
            kind, slot, note_event_id, source, d_tag, region_code
        ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23)
        ON CONFLICT(event_id) DO UPDATE SET
            expires_at=excluded.expires_at,
            message=excluded.message,
            tags_json=excluded.tags_json,
            content_json=excluded.content_json,
            cancelled=excluded.cancelled,
            kind=excluded.kind,
            slot=excluded.slot,
            note_event_id=excluded.note_event_id,
            source=excluded.source,
            d_tag=excluded.d_tag,
            region_code=excluded.region_code"#,
        params![
            event.id.to_hex(),
            event.pubkey.to_hex(),
            parsed.author_npub,
            wire.subject,
            subject_id,
            wire.message,
            wire.duration_hours as i64,
            wire.expires_at,
            tags_json,
            wire.audience,
            squad_id,
            squad_name,
            squad_kind,
            squad_icon_url,
            event.created_at.as_secs() as i64,
            content_json,
            cancelled as i64,
            parsed.kind as i64,
            wire.slot,
            parsed.note_event_id,
            parsed.source,
            parsed.d_tag,
            wire.region,
        ],
    )
    .map_err(|e| format!("Failed to upsert commons broadcast: {e}"))?;
    Ok(())
}

fn deletion_hides(
    conn: &rusqlite::Connection,
    event_id: &str,
    d_tag: &str,
    author_pubkey: &str,
) -> Result<bool, String> {
    let found: i64 = conn
        .query_row(
            r#"SELECT COUNT(*) FROM commons_deletions
               WHERE deleter_pubkey = ?1
                 AND (target_event_id = ?2 OR coordinate LIKE '%' || ?3)"#,
            params![author_pubkey, event_id, d_tag],
            |r| r.get(0),
        )
        .unwrap_or(0);
    Ok(found > 0)
}

fn ingest_deletion(conn: &rusqlite::Connection, event: &Event) -> Result<bool, String> {
    if event.kind != Kind::EventDeletion {
        return Ok(false);
    }
    if !has_commons_label(&event.tags) {
        return Ok(false);
    }
    let deleter = event.pubkey.to_hex();
    let now = unix_now_secs();
    let mut hid = false;
    for tag in event.tags.iter() {
        if nostr_tags::find_e(&Tags::from_list(vec![tag.clone()])).is_some()
            || tag.kind() == TagKind::e()
        {
            if let Some(id) = tag.content() {
                conn.execute(
                    r#"INSERT OR REPLACE INTO commons_deletions
                       (target_event_id, coordinate, deleter_pubkey, created_at)
                       VALUES (?1, '', ?2, ?3)"#,
                    params![id, deleter, now],
                )
                .map_err(|e| e.to_string())?;
                let n = conn
                    .execute(
                        r#"UPDATE commons_broadcasts SET cancelled = 1
                           WHERE (event_id = ?1 OR note_event_id = ?1)
                             AND author_pubkey = ?2"#,
                        params![id, deleter],
                    )
                    .unwrap_or(0);
                hid = hid || n > 0;
            }
        }
    }
    for coord in event.tags.coordinates() {
        if coord.public_key != event.pubkey {
            continue;
        }
        let ident = coord.identifier.clone();
        conn.execute(
            r#"INSERT OR REPLACE INTO commons_deletions
               (target_event_id, coordinate, deleter_pubkey, created_at)
               VALUES (?1, ?2, ?3, ?4)"#,
            params![coord.to_string(), ident, deleter, now],
        )
        .map_err(|e| e.to_string())?;
        let n = conn
            .execute(
                r#"UPDATE commons_broadcasts SET cancelled = 1
                   WHERE d_tag = ?1 AND author_pubkey = ?2"#,
                params![coord.identifier, deleter],
            )
            .unwrap_or(0);
        hid = hid || n > 0;
    }
    Ok(hid)
}

pub(crate) fn ingest_broadcast_event_into(
    conn: &rusqlite::Connection,
    event: &Event,
) -> Result<Option<(CommonsBroadcastWire, String)>, String> {
    ensure_commons_broadcasts_table(conn)?;
    if ingest_deletion(conn, event)? {
        prune_expired_broadcasts(conn)?;
        return Ok(None);
    }
    let Some(parsed) = parse_any_broadcast(event) else {
        return Ok(None);
    };
    upsert_broadcast_row(conn, event, &parsed)?;
    crate::commons_trending::record_trending_tags(
        conn,
        &event.pubkey.to_hex(),
        event.created_at.as_secs() as i64,
        &parsed.wire.tags,
    );
    prune_expired_broadcasts(conn)?;
    Ok(Some((parsed.wire, parsed.author_npub)))
}

pub(crate) async fn ingest_live_broadcast_event(event: &Event) {
    let captured_generation = crate::current_login_generation();
    let Some(handle) = crate::TAURI_APP.get() else {
        return;
    };
    let conn = match crate::account_manager::get_db_connection(handle) {
        Ok(conn) => conn,
        Err(_) => return,
    };
    if captured_generation != crate::current_login_generation() {
        crate::account_manager::return_db_connection(conn);
        return;
    }
    let result = ingest_broadcast_event_into(&conn, event);
    crate::account_manager::return_db_connection(conn);
    if captured_generation != crate::current_login_generation() {
        return;
    }
    if result.ok().flatten().is_none() && event.kind != Kind::EventDeletion {
        return;
    }
    let _ = handle.emit(
        "commons_broadcasts_changed",
        serde_json::json!({ "event_id": event.id.to_hex() }),
    );
}

fn row_to_dto_with_cancelled(
    row: &rusqlite::Row<'_>,
) -> rusqlite::Result<(CommonsBroadcastDto, bool)> {
    let tags_json: String = row.get(8)?;
    let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
    let dto = CommonsBroadcastDto {
        event_id: row.get(0)?,
        author_npub: row.get(2)?,
        subject: row.get(3)?,
        subject_id: row.get(4)?,
        message: row.get(5)?,
        duration_hours: row.get::<_, i64>(6)? as u32,
        expires_at: row.get(7)?,
        tags,
        audience: row.get(9)?,
        squad_id: row.get(10)?,
        squad_name: row.get(11)?,
        squad_kind: row.get(12)?,
        squad_icon_url: row.get(13)?,
        created_at: row.get(14)?,
        slot: row.get::<_, String>(16).unwrap_or_else(|_| COMMONS_SLOT_GENERAL.into()),
        d_tag: row.get::<_, String>(17).unwrap_or_default(),
        source: row.get::<_, String>(18).unwrap_or_else(|_| SOURCE_LEGACY.into()),
        note_event_id: row.get(19).ok(),
        kind: row.get::<_, i64>(20).unwrap_or(COMMONS_BROADCAST_KIND as i64) as u16,
        relays_accepted: 0,
        relays_total: 0,
        region_code: row.get(21).ok().flatten(),
    };
    let cancelled = row.get::<_, i64>(15)? != 0;
    Ok((dto, cancelled))
}

const LIST_SQL: &str = r#"SELECT event_id, author_pubkey, author_npub, subject, subject_id, message,
                      duration_hours, expires_at, tags_json, audience, squad_id, squad_name,
                      squad_kind, squad_icon_url, created_at, cancelled, slot, d_tag, source,
                      note_event_id, kind, region_code
               FROM commons_broadcasts
               WHERE expires_at > ?1
               ORDER BY created_at DESC"#;

fn list_active_broadcasts(
    conn: &rusqlite::Connection,
    limit: u32,
) -> Result<Vec<CommonsBroadcastDto>, String> {
    let now = unix_now_secs();
    let mut stmt = conn.prepare(LIST_SQL).map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![now], row_to_dto_with_cancelled)
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect::<Vec<_>>();

    let mut best: HashMap<(String, String), (CommonsBroadcastDto, bool, i32)> = HashMap::new();
    for (dto, cancelled) in rows {
        let logical_slot = if dto.d_tag == COMMONS_BROADCAST_D_TAG {
            COMMONS_SLOT_GENERAL.to_string()
        } else {
            dto.slot.clone()
        };
        let key = (dto.author_npub.clone(), logical_slot);
        let rank = match dto.source.as_str() {
            SOURCE_STRUCTURED => 2,
            SOURCE_NOTE => 1,
            _ => 0,
        };
        best.entry(key)
            .and_modify(|cur| {
                if dto.created_at > cur.0.created_at
                    || (dto.created_at == cur.0.created_at && rank > cur.2)
                {
                    *cur = (dto.clone(), cancelled, rank);
                }
            })
            .or_insert((dto, cancelled, rank));
    }
    let mut by_author_subject: HashMap<(String, String), Vec<CommonsBroadcastDto>> = HashMap::new();
    for ((author, _), (dto, cancelled, _)) in best {
        if cancelled {
            continue;
        }
        by_author_subject
            .entry((author, dto.subject.clone()))
            .or_default()
            .push(dto);
    }
    let mut out = Vec::new();
    for ((_, subject), mut rows) in by_author_subject {
        rows.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        let cap = if subject == "user" {
            1
        } else {
            crate::app_config::COMMONS_MAX_SQUAD_SLOTS
        };
        rows.truncate(cap);
        out.extend(rows);
    }
    out.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    out.truncate(limit as usize);
    Ok(out)
}

fn count_active_squad_slots(
    conn: &rusqlite::Connection,
    author_npub: &str,
    except_d: &str,
) -> Result<usize, String> {
    let active = list_active_broadcasts(conn, 50)?;
    Ok(active
        .iter()
        .filter(|d| d.author_npub == author_npub && d.d_tag != except_d && d.subject == "squad")
        .count())
}

async fn collect_filter_events(
    client: &Client,
    urls: &[RelayUrl],
    filter: Filter,
) -> Result<Vec<Event>, String> {
    let mut events = client
        .stream_events_from(urls.to_vec(), filter, Duration::from_secs(12))
        .await
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    while let Some(event) = events.next().await {
        out.push(event);
    }
    Ok(out)
}

fn ingest_collected(conn: &rusqlite::Connection, events: &[Event]) -> u32 {
    let mut ingested = 0u32;
    for event in events {
        if ingest_broadcast_event_into(conn, event)
            .ok()
            .flatten()
            .is_some()
        {
            ingested += 1;
        }
    }
    ingested
}

async fn sync_broadcasts_from_relays(limit: u32) -> Result<u32, String> {
    let client = get_nostr_client().map_err(|_| "Nostr client not initialized".to_string())?;
    ensure_commons_relays_in_pool(&client).await;
    let urls = crate::trusted_relays::commons_relays();
    let since = unix_now_secs().saturating_sub(COMMONS_FETCH_LOOKBACK_SECS as i64);
    let structured = collect_filter_events(
        &client,
        &urls,
        commons_structured_fetch_filter(since, limit as usize),
    )
    .await
    .unwrap_or_default();
    let notes = collect_filter_events(
        &client,
        &urls,
        commons_note_fetch_filter(since, limit as usize),
    )
    .await
    .unwrap_or_default();
    let deletions = collect_filter_events(
        &client,
        &urls,
        commons_deletion_fetch_filter(since, limit as usize),
    )
    .await
    .unwrap_or_default();
    let legacy = collect_filter_events(
        &client,
        &urls,
        commons_legacy_fetch_filter(since, limit as usize),
    )
    .await
    .unwrap_or_default();

    let handle = crate::TAURI_APP
        .get()
        .ok_or_else(|| "App handle not initialized".to_string())?;
    let conn = crate::account_manager::get_db_connection(handle)?;
    ensure_commons_broadcasts_table(&conn)?;
    prune_expired_broadcasts(&conn)?;
    let mut ingested = ingest_collected(&conn, &structured);
    ingested += ingest_collected(&conn, &notes);
    let _ = ingest_collected(&conn, &deletions);
    ingested += ingest_collected(&conn, &legacy);
    crate::account_manager::return_db_connection(conn);
    Ok(ingested)
}

async fn sync_broadcasts_by_tags(tags: &[String], limit: u32) -> Result<u32, String> {
    let client = get_nostr_client().map_err(|_| "Nostr client not initialized".to_string())?;
    ensure_commons_relays_in_pool(&client).await;
    let urls = crate::trusted_relays::commons_relays();
    let since = unix_now_secs().saturating_sub(COMMONS_FETCH_LOOKBACK_SECS as i64);
    let structured = collect_filter_events(
        &client,
        &urls,
        commons_tag_fetch_filter([commons_kind()], since, limit as usize, tags),
    )
    .await
    .unwrap_or_default();
    let notes = collect_filter_events(
        &client,
        &urls,
        commons_tag_fetch_filter([Kind::TextNote], since, limit as usize, tags),
    )
    .await
    .unwrap_or_default();
    let handle = crate::TAURI_APP
        .get()
        .ok_or_else(|| "App handle not initialized".to_string())?;
    let conn = crate::account_manager::get_db_connection(handle)?;
    ensure_commons_broadcasts_table(&conn)?;
    prune_expired_broadcasts(&conn)?;
    let mut ingested = ingest_collected(&conn, &structured);
    ingested += ingest_collected(&conn, &notes);
    crate::account_manager::return_db_connection(conn);
    Ok(ingested)
}

async fn sync_broadcasts_by_region(region_code: &str, limit: u32) -> Result<u32, String> {
    let client = get_nostr_client().map_err(|_| "Nostr client not initialized".to_string())?;
    ensure_commons_relays_in_pool(&client).await;
    let urls = crate::trusted_relays::commons_relays();
    let since = unix_now_secs().saturating_sub(COMMONS_FETCH_LOOKBACK_SECS as i64);
    let structured = collect_filter_events(
        &client,
        &urls,
        commons_region_fetch_filter([commons_kind()], since, limit as usize, region_code),
    )
    .await
    .unwrap_or_default();
    let notes = collect_filter_events(
        &client,
        &urls,
        commons_region_fetch_filter([Kind::TextNote], since, limit as usize, region_code),
    )
    .await
    .unwrap_or_default();
    let handle = crate::TAURI_APP
        .get()
        .ok_or_else(|| "App handle not initialized".to_string())?;
    let conn = crate::account_manager::get_db_connection(handle)?;
    ensure_commons_broadcasts_table(&conn)?;
    prune_expired_broadcasts(&conn)?;
    let mut ingested = ingest_collected(&conn, &structured);
    ingested += ingest_collected(&conn, &notes);
    crate::account_manager::return_db_connection(conn);
    Ok(ingested)
}

pub(crate) async fn ensure_commons_relays_in_pool(client: &Client) {
    for url in crate::trusted_relays::commons_relays() {
        if client.pool().relay(&url).await.is_ok() {
            continue;
        }
        let opts = RelayOptions::new().flags(RelayServiceFlags::WRITE | RelayServiceFlags::PING);
        let _ = client.pool().add_relay(url.clone(), opts).await;
        if let Ok(relay) = client.pool().relay(&url).await {
            relay.flags().add(RelayServiceFlags::READ);
        }
    }
    let _ = client.try_connect(Duration::from_secs(4)).await;
}

fn publish_pair_succeeded(note_ok: bool, structured_ok: bool) -> bool {
    note_ok || structured_ok
}

pub(crate) fn require_relay_accept(success_len: usize, what: &str) -> Result<(), String> {
    if success_len == 0 {
        return Err(format!("No relay accepted the {what}"));
    }
    Ok(())
}

fn schedule_missing_half_retry(client: Client, event: Event, urls: Vec<RelayUrl>) {
    tokio::spawn(async move {
        for delay in RETRY_DELAYS_SECS {
            tokio::time::sleep(Duration::from_secs(delay)).await;
            match client.send_event_to(urls.clone(), &event).await {
                Ok(out) => {
                    crate::cmds::relays::record_send_outcome(&event, &out);
                    if !out.success.is_empty() {
                        return;
                    }
                }
                Err(_) => {}
            }
        }
    });
}

struct SignedPair {
    note: Event,
    structured: Event,
    author_npub: String,
}

async fn sign_pair<R: Runtime>(
    handle: &AppHandle<R>,
    client: &Client,
    subject: &str,
    squad_id: Option<&str>,
    wire: &CommonsBroadcastWire,
    d_tag: &str,
) -> Result<SignedPair, String> {
    let content = serde_json::to_string(wire).map_err(|e| e.to_string())?;
    if subject == "squad" {
        let squad_id = squad_id.ok_or_else(|| "squad id required".to_string())?;
        let (inbox_keys, inbox_npub) =
            crate::join_inbox::inbox_keys_for_holder(handle, squad_id).await?;
        let pk = inbox_keys.public_key();
        let note = crate::nostr_sign::sign_with(kind1_event_builder(wire, d_tag, pk), &inbox_keys)?;
        let structured = crate::nostr_sign::sign_with(
            structured_event_builder(wire, &content, d_tag, note.id),
            &inbox_keys,
        )?;
        Ok(SignedPair {
            note,
            structured,
            author_npub: inbox_npub,
        })
    } else {
        let signer = client.signer().await.map_err(|e| e.to_string())?;
        let pk = signer.get_public_key().await.map_err(|e| e.to_string())?;
        let author_npub = pk.to_bech32().map_err(|e| e.to_string())?;
        let note = client
            .sign_event_builder(kind1_event_builder(wire, d_tag, pk))
            .await
            .map_err(|e| e.to_string())?;
        let structured = client
            .sign_event_builder(structured_event_builder(wire, &content, d_tag, note.id))
            .await
            .map_err(|e| e.to_string())?;
        Ok(SignedPair {
            note,
            structured,
            author_npub,
        })
    }
}

async fn publish_pair(
    client: &Client,
    pair: &SignedPair,
) -> Result<(u32, u32, bool, bool), String> {
    ensure_commons_relays_in_pool(client).await;
    let urls = crate::trusted_relays::commons_relays();
    let total = urls.len() as u32;
    let note_out = client
        .send_event_to(urls.clone(), &pair.note)
        .await
        .map_err(|e| e.to_string())?;
    crate::cmds::relays::record_send_outcome(&pair.note, &note_out);
    let structured_out = client
        .send_event_to(urls.clone(), &pair.structured)
        .await
        .map_err(|e| e.to_string())?;
    crate::cmds::relays::record_send_outcome(&pair.structured, &structured_out);
    let note_ok = !note_out.success.is_empty();
    let structured_ok = !structured_out.success.is_empty();
    if !publish_pair_succeeded(note_ok, structured_ok) {
        return Err("No relay accepted the broadcast".into());
    }
    if !note_ok {
        schedule_missing_half_retry(client.clone(), pair.note.clone(), urls.clone());
    }
    if !structured_ok {
        schedule_missing_half_retry(client.clone(), pair.structured.clone(), urls);
    }
    let mut accepted: std::collections::HashSet<RelayUrl> = note_out.success.clone();
    accepted.extend(structured_out.success.iter().cloned());
    Ok((accepted.len() as u32, total, note_ok, structured_ok))
}

fn squad_profile_hash(name: &str, icon: Option<&str>) -> String {
    let mut hasher = Sha256::new();
    hasher.update(name.as_bytes());
    hasher.update([0u8]);
    hasher.update(icon.unwrap_or("").as_bytes());
    hex::encode(hasher.finalize())
}

fn squad_kind0_json(name: &str, icon: Option<&str>) -> String {
    let mut map = serde_json::Map::new();
    map.insert("name".into(), serde_json::Value::String(name.to_string()));
    map.insert(
        "display_name".into(),
        serde_json::Value::String(name.to_string()),
    );
    map.insert(
        "about".into(),
        serde_json::Value::String(format!(
            "Public Commons profile of the squad {name} on Pacto"
        )),
    );
    if let Some(url) = icon {
        if url.starts_with("https://") {
            map.insert("picture".into(), serde_json::Value::String(url.to_string()));
        }
    }
    serde_json::Value::Object(map).to_string()
}

async fn maybe_publish_squad_kind0<R: Runtime>(
    handle: &AppHandle<R>,
    client: &Client,
    squad: &CommonsSquadWire,
) -> Result<(), String> {
    let hash = squad_profile_hash(&squad.name, squad.icon_url.as_deref());
    let conn = crate::account_manager::get_db_connection(handle)?;
    ensure_commons_broadcasts_table(&conn)?;
    let existing: Option<String> = conn
        .query_row(
            "SELECT content_hash FROM commons_squad_profiles WHERE squad_id = ?1",
            params![squad.id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    crate::account_manager::return_db_connection(conn);
    if existing.as_deref() == Some(hash.as_str()) {
        return Ok(());
    }
    let (inbox_keys, _) = crate::join_inbox::inbox_keys_for_holder(handle, &squad.id).await?;
    let event = crate::nostr_sign::sign_with(
        EventBuilder::new(
            Kind::Metadata,
            squad_kind0_json(&squad.name, squad.icon_url.as_deref()),
        ),
        &inbox_keys,
    )?;
    ensure_commons_relays_in_pool(client).await;
    let urls = crate::trusted_relays::commons_relays();
    if let Ok(out) = client.send_event_to(urls, &event).await {
        crate::cmds::relays::record_send_outcome(&event, &out);
    }
    let conn = crate::account_manager::get_db_connection(handle)?;
    conn.execute(
        r#"INSERT INTO commons_squad_profiles (squad_id, content_hash, updated_at)
           VALUES (?1, ?2, ?3)
           ON CONFLICT(squad_id) DO UPDATE SET content_hash=excluded.content_hash, updated_at=excluded.updated_at"#,
        params![squad.id, hash, unix_now_secs()],
    )
    .map_err(|e| e.to_string())?;
    crate::account_manager::return_db_connection(conn);
    Ok(())
}

fn dto_from_parsed(
    parsed: &ParsedBroadcast,
    event_id: String,
    created_at: i64,
    relays_accepted: u32,
    relays_total: u32,
) -> CommonsBroadcastDto {
    let wire = &parsed.wire;
    CommonsBroadcastDto {
        event_id,
        author_npub: parsed.author_npub.clone(),
        subject: wire.subject.clone(),
        subject_id: subject_id_for(wire, &parsed.author_npub),
        message: wire.message.clone(),
        duration_hours: wire.duration_hours,
        expires_at: wire.expires_at,
        tags: wire.tags.clone(),
        audience: wire.audience.clone(),
        squad_id: wire.squad.as_ref().map(|s| s.id.clone()),
        squad_name: wire.squad.as_ref().map(|s| s.name.clone()),
        squad_kind: wire.squad.as_ref().map(|s| s.kind.clone()),
        squad_icon_url: wire.squad.as_ref().and_then(|s| s.icon_url.clone()),
        created_at,
        slot: wire.slot.clone(),
        d_tag: parsed.d_tag.clone(),
        source: parsed.source.to_string(),
        note_event_id: parsed.note_event_id.clone(),
        kind: parsed.kind,
        relays_accepted,
        relays_total,
        region_code: wire.region.clone(),
    }
}

fn build_wire_from_input(
    input: &CommonsPublishBroadcastInput,
    expires_at: i64,
    slot: String,
) -> Result<CommonsBroadcastWire, String> {
    let subject = input.subject.trim();
    if subject != "user" && subject != "squad" {
        return Err("subject must be user or squad".into());
    }
    let message = input.message.trim();
    if message.is_empty() {
        return Err("message is required".into());
    }
    if !valid_duration_hours(input.duration_hours) {
        return Err("durationHours must be 24, 48, 72, 168, 336, or 720".into());
    }
    let tags = normalize_commons_tags(&input.tags)?;
    let region = normalize_optional_region(input.region_code.as_deref())?;
    if let Some(ref aud) = input.audience {
        if !valid_audience(aud) {
            return Err("Invalid audience".into());
        }
    }
    let squad_wire = if subject == "squad" {
        let s = input
            .squad
            .clone()
            .ok_or_else(|| "squad metadata required for squad broadcasts".to_string())?;
        if s.id.trim().is_empty() || s.name.trim().is_empty() {
            return Err("squad id and name are required".into());
        }
        if s.kind != "squad" && s.kind != "squad-pair" {
            return Err("squad kind must be squad or squad-pair".into());
        }
        Some(CommonsSquadWire {
            id: s.id.trim().to_string(),
            name: s.name.trim().to_string(),
            kind: s.kind,
            icon_url: s.icon_url.filter(|u| !u.trim().is_empty()),
        })
    } else {
        if input.squad.is_some() {
            return Err("squad metadata not allowed for user broadcasts".into());
        }
        None
    };
    Ok(CommonsBroadcastWire {
        schema: COMMONS_BROADCAST_SCHEMA.into(),
        subject: subject.into(),
        message: message.into(),
        tags,
        audience: input.audience.clone(),
        duration_hours: input.duration_hours,
        expires_at,
        slot,
        squad: squad_wire,
        cancelled: None,
        region,
    })
}

#[tauri::command]
pub async fn commons_publish_broadcast<R: Runtime>(
    handle: AppHandle<R>,
    input: CommonsPublishBroadcastInput,
) -> Result<CommonsBroadcastDto, String> {
    crate::migration::require_key_derivation_version_2_on_handle(&handle)?;
    let slot = normalize_slot_slug(input.slot.as_deref().unwrap_or(""))?;
    let slot = if input.subject.trim() == "user" {
        COMMONS_SLOT_USER.to_string()
    } else if slot == COMMONS_SLOT_USER {
        COMMONS_SLOT_GENERAL.to_string()
    } else {
        slot
    };
    let now = unix_now_secs();
    let expires_at = now + (input.duration_hours as i64 * 3600);
    let wire = build_wire_from_input(&input, expires_at, slot.clone())?;
    let d_tag = commons_broadcast_d_tag(
        &wire.subject,
        wire.squad.as_ref().map(|s| s.id.as_str()),
        &slot,
    )?;
    let client = get_nostr_client().map_err(|_| "Nostr client not initialized".to_string())?;
    {
        let conn = crate::account_manager::get_db_connection(&handle)?;
        ensure_commons_broadcasts_table(&conn)?;
        let occupied: i64 = conn
            .query_row(
                r#"SELECT COUNT(*) FROM commons_broadcasts
                   WHERE d_tag = ?1 AND expires_at > ?2 AND cancelled = 0"#,
                params![d_tag, now],
                |r| r.get(0),
            )
            .unwrap_or(0);
        crate::account_manager::return_db_connection(conn);
        if occupied > 0 {
            let mut input = input;
            input.slot = Some(slot);
            return commons_update_broadcast(handle, input).await;
        }
    }
    if wire.subject == "squad" {
        let conn = crate::account_manager::get_db_connection(&handle)?;
        ensure_commons_broadcasts_table(&conn)?;
        let author = {
            let squad_id = wire.squad.as_ref().map(|s| s.id.as_str()).unwrap_or("");
            crate::join_inbox::inbox_npub_for_squad(&handle, squad_id)?
                .unwrap_or_default()
        };
        let n = count_active_squad_slots(&conn, &author, &d_tag)?;
        crate::account_manager::return_db_connection(conn);
        if n >= crate::app_config::COMMONS_MAX_SQUAD_SLOTS {
            return Err(format!(
                "At most {} Commons slots per squad",
                crate::app_config::COMMONS_MAX_SQUAD_SLOTS
            ));
        }
    }
    let pair = sign_pair(
        &handle,
        &client,
        &wire.subject,
        wire.squad.as_ref().map(|s| s.id.as_str()),
        &wire,
        &d_tag,
    )
    .await?;
    let (accepted, total, _, _) = publish_pair(&client, &pair).await?;
    if let Some(ref squad) = wire.squad {
        let _ = maybe_publish_squad_kind0(&handle, &client, squad).await;
    }
    let parsed = ParsedBroadcast {
        wire: wire.clone(),
        author_npub: pair.author_npub.clone(),
        d_tag: d_tag.clone(),
        source: SOURCE_STRUCTURED,
        kind: COMMONS_BROADCAST_KIND,
        note_event_id: Some(pair.note.id.to_hex()),
    };
    let conn = crate::account_manager::get_db_connection(&handle)?;
    ensure_commons_broadcasts_table(&conn)?;
    upsert_broadcast_row(&conn, &pair.structured, &parsed)?;
    prune_expired_broadcasts(&conn)?;
    crate::account_manager::return_db_connection(conn);
    let mut dto = dto_from_parsed(
        &parsed,
        pair.structured.id.to_hex(),
        pair.structured.created_at.as_secs() as i64,
        accepted,
        total,
    );
    dto.note_event_id = Some(pair.note.id.to_hex());
    Ok(dto)
}

#[tauri::command]
pub async fn commons_update_broadcast<R: Runtime>(
    handle: AppHandle<R>,
    input: CommonsPublishBroadcastInput,
) -> Result<CommonsBroadcastDto, String> {
    crate::migration::require_key_derivation_version_2_on_handle(&handle)?;
    let slot = if input.subject.trim() == "user" {
        COMMONS_SLOT_USER.to_string()
    } else {
        normalize_slot_slug(input.slot.as_deref().unwrap_or(""))?
    };
    let d_tag = commons_broadcast_d_tag(
        input.subject.trim(),
        input.squad.as_ref().map(|s| s.id.as_str()),
        &slot,
    )?;
    let client = get_nostr_client().map_err(|_| "Nostr client not initialized".to_string())?;
    let conn = crate::account_manager::get_db_connection(&handle)?;
    ensure_commons_broadcasts_table(&conn)?;
    let now = unix_now_secs();
    let existing: Option<(i64, Option<String>, String)> = conn
        .query_row(
            r#"SELECT expires_at, note_event_id, content_json FROM commons_broadcasts
               WHERE d_tag = ?1 AND expires_at > ?2 AND cancelled = 0
               ORDER BY created_at DESC LIMIT 1"#,
            params![d_tag, now],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    crate::account_manager::return_db_connection(conn);
    let Some((expires_at, old_note_id, _)) = existing else {
        return Err("no active broadcast in this slot to edit".into());
    };
    let mut wire = build_wire_from_input(&input, expires_at, slot)?;
    wire.duration_hours = input.duration_hours;
    wire.expires_at = expires_at;
    let pair = sign_pair(
        &handle,
        &client,
        &wire.subject,
        wire.squad.as_ref().map(|s| s.id.as_str()),
        &wire,
        &d_tag,
    )
    .await?;
    if let Some(old_hex) = old_note_id {
        if let Ok(old_id) = EventId::from_hex(&old_hex) {
            let del = if wire.subject == "squad" {
                let squad_id = wire.squad.as_ref().map(|s| s.id.as_str()).unwrap_or("");
                let (keys, _) = crate::join_inbox::inbox_keys_for_holder(&handle, squad_id).await?;
                crate::nostr_sign::sign_with(note_deletion_builder(old_id), &keys)?
            } else {
                client
                    .sign_event_builder(note_deletion_builder(old_id))
                    .await
                    .map_err(|e| e.to_string())?
            };
            ensure_commons_relays_in_pool(&client).await;
            if let Ok(out) = client
                .send_event_to(crate::trusted_relays::commons_relays(), &del)
                .await
            {
                crate::cmds::relays::record_send_outcome(&del, &out);
            }
        }
    }
    let (accepted, total, _, _) = publish_pair(&client, &pair).await?;
    let parsed = ParsedBroadcast {
        wire: wire.clone(),
        author_npub: pair.author_npub.clone(),
        d_tag: d_tag.clone(),
        source: SOURCE_STRUCTURED,
        kind: COMMONS_BROADCAST_KIND,
        note_event_id: Some(pair.note.id.to_hex()),
    };
    let conn = crate::account_manager::get_db_connection(&handle)?;
    upsert_broadcast_row(&conn, &pair.structured, &parsed)?;
    crate::account_manager::return_db_connection(conn);
    Ok(dto_from_parsed(
        &parsed,
        pair.structured.id.to_hex(),
        pair.structured.created_at.as_secs() as i64,
        accepted,
        total,
    ))
}

#[tauri::command]
pub async fn commons_list_cached_broadcasts(
    limit: Option<u32>,
) -> Result<Vec<CommonsBroadcastDto>, String> {
    let limit = limit.unwrap_or(100).clamp(1, 500);
    let handle = crate::TAURI_APP
        .get()
        .ok_or_else(|| "App handle not initialized".to_string())?;
    let conn = crate::account_manager::get_db_connection(handle)?;
    ensure_commons_broadcasts_table(&conn)?;
    prune_expired_broadcasts(&conn)?;
    let rows = list_active_broadcasts(&conn, limit)?;
    crate::account_manager::return_db_connection(conn);
    Ok(rows)
}

#[tauri::command]
pub async fn commons_fetch_broadcasts(
    limit: Option<u32>,
) -> Result<Vec<CommonsBroadcastDto>, String> {
    let limit = limit.unwrap_or(100).clamp(1, 500);
    let _ = sync_broadcasts_from_relays(limit).await?;
    commons_list_cached_broadcasts(Some(limit)).await
}

#[tauri::command]
pub async fn commons_fetch_broadcasts_by_tags(
    tags: Vec<String>,
    limit: Option<u32>,
) -> Result<Vec<CommonsBroadcastDto>, String> {
    let mut normalized = Vec::new();
    for raw in tags {
        if let Some(t) = normalize_commons_tag(&raw) {
            if t != "new" && !normalized.contains(&t) {
                normalized.push(t);
            }
        }
    }
    if normalized.is_empty() {
        return commons_list_cached_broadcasts(limit).await;
    }
    let limit = limit.unwrap_or(100).clamp(1, 500);
    let _ = sync_broadcasts_by_tags(&normalized, limit).await?;
    commons_list_cached_broadcasts(Some(limit)).await
}

#[tauri::command]
pub async fn commons_fetch_broadcasts_by_region(
    region_code: String,
    limit: Option<u32>,
) -> Result<Vec<CommonsBroadcastDto>, String> {
    let Some(leaf) = crate::commons_regions::resolve_region(&region_code) else {
        return commons_list_cached_broadcasts(limit).await;
    };
    let limit = limit.unwrap_or(100).clamp(1, 500);
    let _ = sync_broadcasts_by_region(&leaf.code, limit).await?;
    commons_list_cached_broadcasts(Some(limit)).await
}

#[tauri::command]
pub fn commons_trending_tags() -> Result<Vec<String>, String> {
    let handle = crate::TAURI_APP
        .get()
        .ok_or_else(|| "App handle not initialized".to_string())?;
    let conn = crate::account_manager::get_db_connection(handle)?;
    let out = crate::commons_trending::list_trending_tags(&conn, unix_now_secs());
    crate::account_manager::return_db_connection(conn);
    out
}

#[tauri::command]
pub async fn commons_get_local_active<R: Runtime>(
    handle: AppHandle<R>,
    subject: String,
    subject_id: String,
    slot: Option<String>,
) -> Result<Option<CommonsBroadcastDto>, String> {
    let subject = subject.trim();
    if subject != "user" && subject != "squad" {
        return Err("subject must be user or squad".into());
    }
    let subject_id = subject_id.trim();
    if subject_id.is_empty() {
        return Err("subjectId is required".into());
    }
    let slot = if subject == "user" {
        COMMONS_SLOT_USER.to_string()
    } else {
        normalize_slot_slug(slot.as_deref().unwrap_or(""))?
    };

    let author_npub = if subject == "squad" {
        crate::join_inbox::inbox_npub_for_squad(&handle, subject_id)?
            .ok_or_else(|| "Join inbox not initialized".to_string())?
    } else {
        let client = get_nostr_client().map_err(|_| "Nostr client not initialized".to_string())?;
        let signer = client.signer().await.map_err(|e| e.to_string())?;
        let pk = signer.get_public_key().await.map_err(|e| e.to_string())?;
        let my_npub = pk.to_bech32().map_err(|e| e.to_string())?;
        if subject_id != my_npub {
            return Err("subjectId must match current user for user broadcasts".into());
        }
        my_npub
    };

    let conn = crate::account_manager::get_db_connection(&handle)?;
    ensure_commons_broadcasts_table(&conn)?;
    prune_expired_broadcasts(&conn)?;
    let now = unix_now_secs();
    let mut stmt = conn
        .prepare(
            r#"SELECT event_id, author_pubkey, author_npub, subject, subject_id, message,
                      duration_hours, expires_at, tags_json, audience, squad_id, squad_name,
                      squad_kind, squad_icon_url, created_at, cancelled, slot, d_tag, source,
                      note_event_id, kind, region_code
               FROM commons_broadcasts
               WHERE author_npub = ?1 AND subject = ?2 AND subject_id = ?3 AND slot = ?4 AND expires_at > ?5
               ORDER BY created_at DESC
               LIMIT 1"#,
        )
        .map_err(|e| e.to_string())?;
    let row = stmt
        .query_row(
            params![author_npub, subject, subject_id, slot, now],
            row_to_dto_with_cancelled,
        )
        .optional()
        .map_err(|e| e.to_string())?;
    drop(stmt);
    crate::account_manager::return_db_connection(conn);
    Ok(row.and_then(|(dto, cancelled)| if cancelled { None } else { Some(dto) }))
}

#[tauri::command]
pub async fn commons_cancel_broadcast<R: Runtime>(
    handle: AppHandle<R>,
    subject: String,
    subject_id: String,
    slot: Option<String>,
) -> Result<(), String> {
    let subject = subject.trim().to_string();
    if subject != "user" && subject != "squad" {
        return Err("subject must be user or squad".into());
    }
    let subject_id = subject_id.trim().to_string();
    if subject_id.is_empty() {
        return Err("subjectId is required".into());
    }
    let slot = if subject == "user" {
        COMMONS_SLOT_USER.to_string()
    } else {
        normalize_slot_slug(slot.as_deref().unwrap_or(""))?
    };

    let client = get_nostr_client().map_err(|_| "Nostr client not initialized".to_string())?;
    let (author_npub, bot_keys) = if subject == "squad" {
        let (keys, inbox_npub) =
            crate::join_inbox::inbox_keys_for_holder(&handle, &subject_id).await?;
        (inbox_npub, Some(keys))
    } else {
        let signer = client.signer().await.map_err(|e| e.to_string())?;
        let pk = signer.get_public_key().await.map_err(|e| e.to_string())?;
        let author_npub = pk.to_bech32().map_err(|e| e.to_string())?;
        if subject_id != author_npub {
            return Err("subjectId must match current user for user broadcasts".into());
        }
        (author_npub, None)
    };

    let now = unix_now_secs();
    let row: Option<(String, Option<String>, String, String)> = {
        let conn = crate::account_manager::get_db_connection(&handle)?;
        ensure_commons_broadcasts_table(&conn)?;
        let found = conn
            .query_row(
                r#"SELECT event_id, note_event_id, d_tag, source FROM commons_broadcasts
                   WHERE author_npub = ?1 AND subject = ?2 AND subject_id = ?3 AND slot = ?4
                     AND expires_at > ?5 AND cancelled = 0
                   ORDER BY created_at DESC LIMIT 1"#,
                params![author_npub, subject, subject_id, slot, now],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        crate::account_manager::return_db_connection(conn);
        found
    };
    let Some((event_id, note_event_id, d_tag, source)) = row else {
        return Ok(());
    };

    if source == SOURCE_LEGACY {
        // REMOVE-AFTER-NEXT-RELEASE: same-d tombstone for 30078.
        let conn = crate::account_manager::get_db_connection(&handle)?;
        conn.execute(
            "UPDATE commons_broadcasts SET cancelled = 1 WHERE event_id = ?1",
            params![event_id],
        )
        .map_err(|e| e.to_string())?;
        crate::account_manager::return_db_connection(conn);
        return Ok(());
    }

    let note_id = note_event_id
        .as_deref()
        .and_then(|h| EventId::from_hex(h).ok());
    let Some(note_id) = note_id else {
        let conn = crate::account_manager::get_db_connection(&handle)?;
        conn.execute(
            "UPDATE commons_broadcasts SET cancelled = 1 WHERE event_id = ?1",
            params![event_id],
        )
        .map_err(|e| e.to_string())?;
        crate::account_manager::return_db_connection(conn);
        return Ok(());
    };

    let pk = if let Some(ref keys) = bot_keys {
        keys.public_key()
    } else {
        let signer = client.signer().await.map_err(|e| e.to_string())?;
        signer.get_public_key().await.map_err(|e| e.to_string())?
    };
    let coord = structured_coordinate(pk, &d_tag);
    let builder = cancel_deletion_builder(note_id, coord);
    let event = if let Some(keys) = bot_keys {
        crate::nostr_sign::sign_with(builder, &keys)?
    } else {
        client
            .sign_event_builder(builder)
            .await
            .map_err(|e| e.to_string())?
    };
    ensure_commons_relays_in_pool(&client).await;
    let send_output = client
        .send_event_to(crate::trusted_relays::commons_relays(), &event)
        .await
        .map_err(|e| e.to_string())?;
    crate::cmds::relays::record_send_outcome(&event, &send_output);

    let conn = crate::account_manager::get_db_connection(&handle)?;
    ensure_commons_broadcasts_table(&conn)?;
    let _ = ingest_deletion(&conn, &event);
    conn.execute(
        "UPDATE commons_broadcasts SET cancelled = 1 WHERE event_id = ?1 OR note_event_id = ?2",
        params![event_id, note_id.to_hex()],
    )
    .map_err(|e| e.to_string())?;
    crate::account_manager::return_db_connection(conn);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lookback_covers_max_duration() {
        let max = [24u32, 48, 72, 168, 336, 720]
            .into_iter()
            .max()
            .unwrap();
        assert!(COMMONS_FETCH_LOOKBACK_SECS >= max as u64 * 3600);
        assert!(COMMONS_FETCH_LOOKBACK_SECS >= 720 * 3600);
    }

    #[test]
    fn slot_d_tags() {
        assert_eq!(
            commons_broadcast_d_tag("user", None, "user").unwrap(),
            "pacto-commons/user"
        );
        assert_eq!(
            commons_broadcast_d_tag("squad", Some("gid"), "general").unwrap(),
            "pacto-commons/squad/gid"
        );
        assert_eq!(
            commons_broadcast_d_tag("squad", Some("gid"), "recruiting").unwrap(),
            "pacto-commons/squad/gid/recruiting"
        );
        assert!(commons_broadcast_d_tag("user", None, "recruiting").is_err());
    }

    #[test]
    fn parse_d_grammar() {
        let user = parse_commons_broadcast_d("pacto-commons/user").unwrap();
        assert_eq!(user.slot, "user");
        let squad = parse_commons_broadcast_d("pacto-commons/squad/abc").unwrap();
        assert_eq!(squad.slot, "general");
        let named = parse_commons_broadcast_d("pacto-commons/squad/abc/recruiting").unwrap();
        assert_eq!(named.slot, "recruiting");
        assert!(parse_commons_broadcast_d("pacto_commons_broadcast")
            .unwrap()
            .legacy);
        assert!(parse_commons_broadcast_d("other").is_none());
    }

    fn sample_wire(expires: i64) -> CommonsBroadcastWire {
        CommonsBroadcastWire {
            schema: COMMONS_BROADCAST_SCHEMA.into(),
            subject: "user".into(),
            message: "hello".into(),
            tags: vec!["neo".into()],
            audience: Some("active_user".into()),
            duration_hours: 24,
            expires_at: expires,
            slot: COMMONS_SLOT_USER.into(),
            squad: None,
            cancelled: None,
            region: None,
        }
    }

    #[test]
    fn builders_emit_kind1_and_30790_not_30078() {
        let keys = Keys::generate();
        let created = unix_now_secs();
        let expires = created + 86400;
        let wire = sample_wire(expires);
        let d = "pacto-commons/user";
        let note = crate::nostr_sign::sign_with(
            kind1_event_builder(&wire, d, keys.public_key())
                .custom_created_at(Timestamp::from_secs(created as u64)),
            &keys,
        )
        .unwrap();
        let structured = crate::nostr_sign::sign_with(
            structured_event_builder(
                &wire,
                &serde_json::to_string(&wire).unwrap(),
                d,
                note.id,
            )
            .custom_created_at(Timestamp::from_secs(created as u64)),
            &keys,
        )
        .unwrap();
        assert_eq!(note.kind, Kind::TextNote);
        assert_eq!(structured.kind, commons_kind());
        assert_ne!(note.kind, Kind::ApplicationSpecificData);
        assert_ne!(structured.kind, Kind::ApplicationSpecificData);
        assert_eq!(nostr_tags::d_content(&structured.tags), Some(d));
        assert!(has_commons_label(&note.tags));
        assert!(has_commons_label(&structured.tags));
        assert_eq!(
            expiration_secs(&note.tags),
            Some(expires)
        );
        assert_eq!(
            nostr_tags::find_e(&structured.tags)
                .and_then(|t| t.content()),
            Some(note.id.to_hex()).as_deref()
        );
        assert!(note.content.starts_with("user\n\nhello"));
        assert!(note.content.contains("#neo"));
        assert!(!note.content.contains("#new"));
        let parsed = parse_structured(&structured).expect("structured parses");
        assert_eq!(parsed.wire.message, "hello");
    }

    #[test]
    fn fetch_filter_uses_l_not_d() {
        let f = commons_structured_fetch_filter(1_700_000_000, 50);
        let json = serde_json::to_value(&f).unwrap();
        assert!(json.get("#d").is_none());
        assert_eq!(json["#L"], serde_json::json!(["pacto.commons"]));
        assert_eq!(json["kinds"], serde_json::json!([30790]));
        assert_eq!(json["since"], 1_700_000_000);
    }

    #[test]
    fn tag_fetch_filter_includes_l_and_t() {
        let f = commons_tag_fetch_filter(
            [commons_kind()],
            1_700_000_000,
            50,
            &["neo".into(), "dao".into()],
        );
        let json = serde_json::to_value(&f).unwrap();
        assert_eq!(json["#L"], serde_json::json!(["pacto.commons"]));
        let t_tags = json["#t"].as_array().expect("#t");
        assert_eq!(t_tags.len(), 2);
        assert!(t_tags.contains(&serde_json::json!("neo")));
        assert!(t_tags.contains(&serde_json::json!("dao")));
        assert_eq!(json["kinds"], serde_json::json!([30790]));
    }

    #[test]
    fn region_fetch_filter_includes_l_and_lowercase_l() {
        let f = commons_region_fetch_filter(
            [commons_kind()],
            1_700_000_000,
            50,
            "us-ca-bayarea",
        );
        let json = serde_json::to_value(&f).unwrap();
        assert_eq!(json["#L"], serde_json::json!(["pacto.commons"]));
        let l_tags = json["#l"].as_array().expect("#l");
        assert!(l_tags.contains(&serde_json::json!("us-ca-bayarea")));
        assert_eq!(json["kinds"], serde_json::json!([30790]));
    }

    fn region_l_codes(tags: &Tags) -> Vec<String> {
        crate::commons_regions::region_l_values(tags)
    }

    #[test]
    fn builders_emit_region_labels_on_kind1_and_30790() {
        let keys = Keys::generate();
        let created = unix_now_secs();
        let expires = created + 86400;
        let mut wire = sample_wire(expires);
        wire.region = Some("us-ca-bayarea".into());
        let (note, structured) = sign_pair_at(&keys, &wire, "pacto-commons/user", created);
        for tags in [&note.tags, &structured.tags] {
            assert!(has_commons_label(tags));
            let codes = region_l_codes(tags);
            assert_eq!(codes, vec!["us", "us-ca", "us-ca-bayarea"]);
            assert!(!tags.iter().any(|t| nostr_tags::is_letter(t, Alphabet::T)
                && crate::commons_regions::is_valid_region_code(t.content().unwrap_or(""))));
            assert!(!tags.iter().any(|t| {
                t.clone().to_vec().first().map(String::as_str) == Some("g")
            }));
        }
        let parsed = parse_structured(&structured).expect("structured");
        assert_eq!(parsed.wire.region.as_deref(), Some("us-ca-bayarea"));
    }

    #[test]
    fn builders_subdivision_and_country_region_counts() {
        let keys = Keys::generate();
        let created = unix_now_secs();
        let expires = created + 86400;
        let mut cal = sample_wire(expires);
        cal.region = Some("us-ca".into());
        let (note, structured) = sign_pair_at(&keys, &cal, "pacto-commons/user", created);
        assert_eq!(region_l_codes(&note.tags).len(), 2);
        assert_eq!(region_l_codes(&structured.tags).len(), 2);

        let mut us = sample_wire(expires);
        us.region = Some("us".into());
        let (note, structured) = sign_pair_at(&keys, &us, "pacto-commons/user", created);
        assert_eq!(region_l_codes(&note.tags).len(), 1);
        assert_eq!(region_l_codes(&structured.tags).len(), 1);
    }

    #[test]
    fn publish_input_rejects_unknown_region() {
        let err = normalize_optional_region(Some("not-a-place")).unwrap_err();
        assert!(err.contains("Unknown region"));
        assert_eq!(normalize_optional_region(Some("us-ca-sf")).unwrap().as_deref(), Some("us-ca-bayarea"));
        assert_eq!(normalize_optional_region(None).unwrap(), None);
    }

    #[test]
    fn cancel_builder_lists_both_targets() {
        let keys = Keys::generate();
        let note_id = EventId::all_zeros();
        let coord = structured_coordinate(keys.public_key(), "pacto-commons/user");
        let event = crate::nostr_sign::sign_with(cancel_deletion_builder(note_id, coord), &keys)
            .unwrap();
        assert_eq!(event.kind, Kind::EventDeletion);
        assert!(has_commons_label(&event.tags));
        assert!(event
            .tags
            .iter()
            .any(|t| t.kind() == TagKind::e() && t.content() == Some(&note_id.to_hex())));
    }

    #[test]
    fn kind0_omits_non_https_picture() {
        let json = squad_kind0_json("Neo", Some("http://insecure.example/a.png"));
        let v: serde_json::Value = serde_json::from_str(&json).unwrap();
        assert!(v.get("picture").is_none());
        let json = squad_kind0_json("Neo", Some("https://cdn.example/a.png"));
        let v: serde_json::Value = serde_json::from_str(&json).unwrap();
        assert_eq!(v["picture"], "https://cdn.example/a.png");
    }

    fn user_legacy_event(keys: &Keys, created: i64, expires: i64, cancelled: bool) -> Event {
        let content = format!(
            r#"{{"schema":"pacto.commons.broadcast.v1","subject":"user","message":"hello","durationHours":24,"expiresAt":{expires},"tags":["neo"],"cancelled":{cancelled}}}"#
        );
        EventBuilder::new(Kind::ApplicationSpecificData, &content)
            .tag(nostr_tags::d_tag([COMMONS_BROADCAST_D_TAG]))
            .tag(nostr_tags::custom_tag("client", [COMMONS_CLIENT_TAG]))
            .tag(nostr_tags::custom_tag("subject", ["user"]))
            .tag(nostr_tags::custom_tag("exp", [expires.to_string()]))
            .tag(nostr_tags::letter_tag(Alphabet::T, ["neo"]))
            .custom_created_at(Timestamp::from_secs(created as u64))
            .sign_with_keys(keys)
            .unwrap()
    }

    #[test]
    fn legacy_exp_still_parses() {
        let keys = Keys::generate();
        let created = unix_now_secs();
        let event = user_legacy_event(&keys, created, created + 86400, false);
        let parsed = parse_legacy_30078(&event).expect("legacy");
        assert_eq!(parsed.source, SOURCE_LEGACY);
        assert_eq!(parsed.wire.message, "hello");
    }

    fn sign_pair_at(keys: &Keys, wire: &CommonsBroadcastWire, d: &str, created: i64) -> (Event, Event) {
        let note = crate::nostr_sign::sign_with(
            kind1_event_builder(wire, d, keys.public_key())
                .custom_created_at(Timestamp::from_secs(created as u64)),
            keys,
        )
        .unwrap();
        let structured = crate::nostr_sign::sign_with(
            structured_event_builder(wire, &serde_json::to_string(wire).unwrap(), d, note.id)
                .custom_created_at(Timestamp::from_secs(created as u64)),
            keys,
        )
        .unwrap();
        (note, structured)
    }

    fn squad_wire(expires: i64, slot: &str, gid: &str, msg: &str) -> CommonsBroadcastWire {
        CommonsBroadcastWire {
            schema: COMMONS_BROADCAST_SCHEMA.into(),
            subject: "squad".into(),
            message: msg.into(),
            tags: vec!["neo".into()],
            audience: None,
            duration_hours: 24,
            expires_at: expires,
            slot: slot.into(),
            squad: Some(CommonsSquadWire {
                id: gid.into(),
                name: "Neo".into(),
                kind: "squad".into(),
                icon_url: None,
            }),
            cancelled: None,
            region: None,
        }
    }

    #[test]
    fn ingest_structured_and_two_squad_slots() {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        let keys = Keys::generate();
        let created = unix_now_secs();
        let expires = created + 86400;
        let user = sample_wire(expires);
        let (_, structured) = sign_pair_at(&keys, &user, "pacto-commons/user", created);
        ingest_broadcast_event_into(&conn, &structured).unwrap();

        let gid = "group1";
        for (slot, msg) in [("general", "g"), ("recruiting", "r")] {
            let w = squad_wire(expires, slot, gid, msg);
            let d = commons_broadcast_d_tag("squad", Some(gid), slot).unwrap();
            let (_, s) = sign_pair_at(&keys, &w, &d, created);
            ingest_broadcast_event_into(&conn, &s).unwrap();
        }

        let active = list_active_broadcasts(&conn, 100).unwrap();
        assert!(active.iter().any(|d| d.slot == "user"));
        assert!(active.iter().any(|d| d.slot == "general" && d.message == "g"));
        assert!(active.iter().any(|d| d.slot == "recruiting"));
    }

    #[test]
    fn readers_cap_squad_slots_at_three() {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        let keys = Keys::generate();
        let created = unix_now_secs();
        let expires = created + 86400;
        let gid = "group1";
        for (i, slot) in ["general", "recruiting", "events", "extra"].into_iter().enumerate() {
            let w = squad_wire(expires, slot, gid, slot);
            let d = commons_broadcast_d_tag("squad", Some(gid), slot).unwrap();
            let (_, s) = sign_pair_at(&keys, &w, &d, created + i as i64);
            ingest_broadcast_event_into(&conn, &s).unwrap();
        }
        let active = list_active_broadcasts(&conn, 100).unwrap();
        let squad_rows: Vec<_> = active.iter().filter(|d| d.subject == "squad").collect();
        assert_eq!(squad_rows.len(), 3);
        assert!(!squad_rows.iter().any(|d| d.slot == "general"));
    }

    #[test]
    fn kind1_fallback_when_structured_missing() {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        let keys = Keys::generate();
        let created = unix_now_secs();
        let expires = created + 86400;
        let wire = sample_wire(expires);
        let (note, _) = sign_pair_at(&keys, &wire, "pacto-commons/user", created);
        let parsed = parse_kind1_fallback(&note).expect("note fallback");
        assert_eq!(parsed.source, SOURCE_NOTE);
        assert_eq!(parsed.wire.subject, "user");
        assert_eq!(parsed.wire.slot, "user");
        assert!(parsed.wire.tags.contains(&"neo".to_string()));
        ingest_broadcast_event_into(&conn, &note).unwrap();
        let active = list_active_broadcasts(&conn, 10).unwrap();
        assert_eq!(active.len(), 1);
        assert_eq!(active[0].source, SOURCE_NOTE);
    }

    #[test]
    fn structured_preferred_over_kind1() {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        let keys = Keys::generate();
        let created = unix_now_secs();
        let expires = created + 86400;
        let wire = sample_wire(expires);
        let (note, structured) = sign_pair_at(&keys, &wire, "pacto-commons/user", created);
        ingest_broadcast_event_into(&conn, &note).unwrap();
        ingest_broadcast_event_into(&conn, &structured).unwrap();
        let active = list_active_broadcasts(&conn, 10).unwrap();
        assert_eq!(active.len(), 1);
        assert_eq!(active[0].source, SOURCE_STRUCTURED);
    }

    #[test]
    fn day5_broadcast_still_parses() {
        let keys = Keys::generate();
        let created = unix_now_secs() - 5 * 86400;
        let expires = created + 168 * 3600;
        let mut wire = sample_wire(expires);
        wire.duration_hours = 168;
        let (_, structured) = sign_pair_at(&keys, &wire, "pacto-commons/user", created);
        assert!(parse_structured(&structured).is_some());
        let too_old = unix_now_secs() - 31 * 86400;
        assert!(too_old < unix_now_secs() - COMMONS_FETCH_LOOKBACK_SECS as i64);
    }

    #[test]
    fn expired_event_is_never_listed() {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        let keys = Keys::generate();
        let created = unix_now_secs() - 100_000;
        let event = user_legacy_event(&keys, created, unix_now_secs() + 3600, false);
        ingest_broadcast_event_into(&conn, &event).ok();
        let expired = user_legacy_event(&keys, created, created - 10, false);
        assert!(ingest_broadcast_event_into(&conn, &expired).unwrap().is_none());
    }

    #[test]
    fn retry_schedule_is_30s_2min_10min() {
        assert_eq!(RETRY_DELAYS_SECS, [30, 120, 600]);
    }

    #[test]
    fn one_of_six_relays_is_success() {
        assert!(publish_pair_succeeded(true, false));
        assert!(publish_pair_succeeded(false, true));
        assert!(!publish_pair_succeeded(false, false));
    }

    #[test]
    fn empty_relay_accept_fails_closed() {
        assert!(require_relay_accept(0, "list").is_err());
        assert!(require_relay_accept(1, "list").is_ok());
    }

    #[test]
    fn kind0_hash_changes_with_name_or_icon() {
        let a = squad_profile_hash("Neo", Some("https://cdn.example/a.png"));
        let b = squad_profile_hash("Neo", Some("https://cdn.example/b.png"));
        let c = squad_profile_hash("Other", Some("https://cdn.example/a.png"));
        assert_ne!(a, b);
        assert_ne!(a, c);
        assert_eq!(a, squad_profile_hash("Neo", Some("https://cdn.example/a.png")));
    }

    #[test]
    fn v2_json_is_snake_case() {
        let wire = sample_wire(1);
        let json = serde_json::to_value(&wire).unwrap();
        assert_eq!(json["duration_hours"], 24);
        assert_eq!(json["expires_at"], 1);
        assert!(json.get("durationHours").is_none());
    }

    #[test]
    fn nip78_style_policy_hides_30078_from_other_readers() {
        fn would_serve_30078(kind: u16, author: &str, requester: Option<&str>) -> bool {
            if kind == event_kind::APPLICATION_SPECIFIC {
                requester == Some(author)
            } else {
                true
            }
        }
        assert!(!would_serve_30078(30078, "A", Some("B")));
        assert!(would_serve_30078(30078, "A", Some("A")));
        assert!(would_serve_30078(1, "A", Some("B")));
        assert!(would_serve_30078(30790, "A", Some("B")));
    }

    #[test]
    fn ingest_ignores_expired() {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        let keys = Keys::generate();
        let created = unix_now_secs() - 100_000;
        let event = user_legacy_event(&keys, created, created - 100, false);
        assert!(ingest_broadcast_event_into(&conn, &event)
            .unwrap()
            .is_none());
    }

    #[test]
    fn kind5_wrong_pubkey_is_ignored() {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        ensure_commons_broadcasts_table(&conn).unwrap();
        let author = Keys::generate();
        let other = Keys::generate();
        let created = unix_now_secs();
        let expires = created + 86400;
        let wire = sample_wire(expires);
        let d = "pacto-commons/user";
        let note = crate::nostr_sign::sign_with(
            kind1_event_builder(&wire, d, author.public_key())
                .custom_created_at(Timestamp::from_secs(created as u64)),
            &author,
        )
        .unwrap();
        let structured = crate::nostr_sign::sign_with(
            structured_event_builder(&wire, &serde_json::to_string(&wire).unwrap(), d, note.id)
                .custom_created_at(Timestamp::from_secs(created as u64)),
            &author,
        )
        .unwrap();
        ingest_broadcast_event_into(&conn, &structured).unwrap();
        let del = crate::nostr_sign::sign_with(
            cancel_deletion_builder(
                note.id,
                structured_coordinate(author.public_key(), d),
            ),
            &other,
        )
        .unwrap();
        ingest_broadcast_event_into(&conn, &del).unwrap();
        let active = list_active_broadcasts(&conn, 10).unwrap();
        assert_eq!(active.len(), 1);
        let del_ok = crate::nostr_sign::sign_with(
            cancel_deletion_builder(note.id, structured_coordinate(author.public_key(), d)),
            &author,
        )
        .unwrap();
        ingest_broadcast_event_into(&conn, &del_ok).unwrap();
        let active = list_active_broadcasts(&conn, 10).unwrap();
        assert!(active.is_empty());
    }

    #[test]
    fn normalize_tag_matches_shared_vectors() {
        let raw = include_str!("../../src/lib/commons/tag-normalize-vectors.json");
        let rows: Vec<serde_json::Value> = serde_json::from_str(raw).unwrap();
        for row in rows {
            let input = row["input"].as_str().unwrap();
            let expected = row["output"].as_str();
            assert_eq!(
                normalize_commons_tag(input).as_deref(),
                expected,
                "input={input:?}"
            );
        }
    }

    #[test]
    fn author_tags_accept_one_and_five_reject_zero_and_six() {
        assert!(normalize_commons_tags(&[]).is_err());
        assert!(normalize_commons_tags(&["neo".into()]).is_ok());
        assert_eq!(
            normalize_commons_tags(&[
                "a".into(),
                "b".into(),
                "c".into(),
                "d".into(),
                "e".into()
            ])
            .unwrap()
            .len(),
            5
        );
        assert!(normalize_commons_tags(&[
            "a".into(),
            "b".into(),
            "c".into(),
            "d".into(),
            "e".into(),
            "f".into()
        ])
        .is_err());
        assert_eq!(
            normalize_commons_tags(&["neo".into(), "dao".into()]).unwrap(),
            vec!["neo".to_string(), "dao".to_string()]
        );
    }
}
