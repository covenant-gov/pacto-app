//! Dashboard polls over MLS (Kind **30078**): poll-create plus silent vote rumors and a SQLite replica.
//!
//! Replica rows are keyed by **`parent_id`** (squad/network) and **`poll_id`**; `list_dashboard_polls` does not
//! depend on MLS chat beyond ingest. The **`announcements_group_id`** column stores the ingress MLS chat id (the announcements scope used for Kind **30078** sends).

use std::collections::{HashMap, HashSet};

use nostr_sdk::prelude::*;
use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Runtime};

use crate::nostr_tags;
use crate::stored_event::event_kind;
use crate::{db, get_nostr_client, message::Message, TAURI_APP};

pub const DASHBOARD_POLL_D_TAG: &str = "pacto_dashboard_poll";

/// Parsed vote rumor. `option_ids` wins when both shapes are present.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedPollVote {
    pub parent_id: String,
    pub poll_id: String,
    pub ballot: ParsedBallot,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ParsedBallot {
    Ids(Vec<String>),
    Legacy(String),
}

#[derive(Debug, Deserialize)]
struct VoteWireIn {
    schema: String,
    action: String,
    parent_id: String,
    poll_id: String,
    #[serde(default)]
    option_id: Option<String>,
    #[serde(default)]
    option_ids: Option<Vec<String>>,
}

#[derive(Debug, Serialize)]
struct VoteWireOut<'a> {
    schema: &'a str,
    action: &'a str,
    parent_id: &'a str,
    poll_id: &'a str,
    option_ids: &'a [String],
}

/// Announcement-style payload for poll create (matches frontend `type` + `payload`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DashboardPollCreatedPayload {
    pub parent_id: String,
    pub poll_id: String,
    pub title: String,
    #[serde(default)]
    pub description: String,
    pub options: Vec<PollOptionWire>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vote_method: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rank_limit: Option<RankLimitWire>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_selections: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(untagged)]
pub enum RankLimitWire {
    N(u32),
    All(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PollOptionWire {
    pub id: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DashboardPollAnnounceEnvelope {
    #[serde(rename = "type")]
    pub announce_type: String,
    pub payload: DashboardPollCreatedPayload,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum VoteMethod {
    Single,
    Multi,
    Ranked,
}

impl VoteMethod {
    fn as_str(self) -> &'static str {
        match self {
            Self::Single => "single",
            Self::Multi => "multi",
            Self::Ranked => "ranked",
        }
    }

    fn from_stored(raw: &str) -> Self {
        match raw.trim() {
            "multi" => Self::Multi,
            "ranked" => Self::Ranked,
            _ => Self::Single,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum RankLimit {
    All,
    Top(u32),
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct PollRules {
    method: VoteMethod,
    rank_limit: Option<RankLimit>,
    max_selections: Option<u32>,
}

impl PollRules {
    fn plain_single() -> Self {
        Self {
            method: VoteMethod::Single,
            rank_limit: None,
            max_selections: None,
        }
    }

    fn is_plain_single(&self) -> bool {
        self.method == VoteMethod::Single
            && self.rank_limit.is_none()
            && self.max_selections.is_none()
    }
}

fn hash_poll_payload(
    title: &str,
    description: &str,
    options_json: &str,
    rules: &PollRules,
) -> String {
    let mut hasher = Sha256::new();
    hasher.update(title.as_bytes());
    hasher.update(b"|");
    hasher.update(description.as_bytes());
    hasher.update(b"|");
    hasher.update(options_json.as_bytes());
    if !rules.is_plain_single() {
        hasher.update(b"|");
        hasher.update(rules.method.as_str().as_bytes());
        hasher.update(b"|");
        hasher.update(rank_token(rules).as_bytes());
        hasher.update(b"|");
        hasher.update(max_token(rules).as_bytes());
    }
    format!("{:x}", hasher.finalize())
}

fn rank_token(rules: &PollRules) -> String {
    match rules.rank_limit {
        Some(RankLimit::All) => "all".to_string(),
        Some(RankLimit::Top(n)) => n.to_string(),
        None => String::new(),
    }
}

fn max_token(rules: &PollRules) -> String {
    rules
        .max_selections
        .map(|n| n.to_string())
        .unwrap_or_default()
}

fn validate_options(opts: &[PollOptionWire]) -> bool {
    let mut ids = HashSet::new();
    opts.len() >= 2
        && opts.iter().all(|o| {
            !o.id.trim().is_empty() && !o.label.trim().is_empty() && ids.insert(o.id.as_str())
        })
}

fn rules_from_payload(payload: &DashboardPollCreatedPayload) -> Result<PollRules, String> {
    let n = payload.options.len();
    let raw = payload
        .vote_method
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let method = match raw {
        None | Some("single") => VoteMethod::Single,
        Some("multi") => VoteMethod::Multi,
        Some("ranked") => VoteMethod::Ranked,
        Some(_) => VoteMethod::Single,
    };
    let rank_limit = match &payload.rank_limit {
        None => None,
        Some(RankLimitWire::N(k)) => Some(RankLimit::Top(*k)),
        Some(RankLimitWire::All(s)) if s.trim() == "all" => Some(RankLimit::All),
        Some(_) => return Err("Invalid rank limit".into()),
    };
    match method {
        VoteMethod::Single => {
            if rank_limit.is_some() || payload.max_selections.is_some() {
                return Err("Single polls do not take a rank limit or selection cap".into());
            }
            Ok(PollRules::plain_single())
        }
        VoteMethod::Multi => {
            if rank_limit.is_some() {
                return Err("Multi polls do not take a rank limit".into());
            }
            if let Some(cap) = payload.max_selections {
                if cap < 1 || cap as usize > n {
                    return Err("Max selections must be from 1 through the option count".into());
                }
            }
            Ok(PollRules {
                method,
                rank_limit: None,
                max_selections: payload.max_selections,
            })
        }
        VoteMethod::Ranked => {
            if payload.max_selections.is_some() {
                return Err("Ranked polls do not take a selection cap".into());
            }
            match rank_limit {
                Some(RankLimit::All) => Ok(PollRules {
                    method,
                    rank_limit: Some(RankLimit::All),
                    max_selections: None,
                }),
                Some(RankLimit::Top(k)) if k >= 2 && (k as usize) <= n => Ok(PollRules {
                    method,
                    rank_limit: Some(RankLimit::Top(k)),
                    max_selections: None,
                }),
                _ => Err("Rank limit must be all or N from 2 through the option count".into()),
            }
        }
    }
}

fn rules_from_stored(
    method_raw: &str,
    rank_raw: Option<&str>,
    max_raw: Option<i64>,
    option_count: usize,
) -> PollRules {
    let method = VoteMethod::from_stored(method_raw);
    match method {
        VoteMethod::Single => PollRules::plain_single(),
        VoteMethod::Multi => {
            let max_selections = max_raw
                .and_then(|n| u32::try_from(n).ok())
                .filter(|n| *n >= 1 && option_count > 0 && (*n as usize) <= option_count);
            PollRules {
                method,
                rank_limit: None,
                max_selections,
            }
        }
        VoteMethod::Ranked => {
            let rank_limit = match rank_raw.map(str::trim) {
                Some("all") => Some(RankLimit::All),
                Some(s) => s.parse::<u32>().ok().and_then(|n| {
                    if n >= 2 && option_count > 0 && (n as usize) <= option_count {
                        Some(RankLimit::Top(n))
                    } else {
                        None
                    }
                }),
                None => None,
            };
            PollRules {
                method,
                rank_limit,
                max_selections: None,
            }
        }
    }
}

fn stamp_rules(payload: &mut DashboardPollCreatedPayload, rules: &PollRules) {
    if rules.is_plain_single() {
        payload.vote_method = None;
        payload.rank_limit = None;
        payload.max_selections = None;
        return;
    }
    payload.vote_method = Some(rules.method.as_str().to_string());
    payload.rank_limit = match rules.rank_limit {
        Some(RankLimit::All) => Some(RankLimitWire::All("all".into())),
        Some(RankLimit::Top(n)) => Some(RankLimitWire::N(n)),
        None => None,
    };
    payload.max_selections = rules.max_selections;
}

fn rank_limit_arg(raw: Option<String>) -> Result<Option<RankLimitWire>, String> {
    let Some(raw) = raw else {
        return Ok(None);
    };
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    if trimmed == "all" {
        return Ok(Some(RankLimitWire::All("all".into())));
    }
    match trimmed.parse::<u32>() {
        Ok(n) => Ok(Some(RankLimitWire::N(n))),
        Err(_) => Err("Invalid rank limit".into()),
    }
}

fn rank_limit_db(rules: &PollRules) -> Option<String> {
    match rules.rank_limit {
        Some(RankLimit::All) => Some("all".to_string()),
        Some(RankLimit::Top(n)) => Some(n.to_string()),
        None => None,
    }
}

/// Try parse vote wire from JSON content.
pub fn try_parse_vote(content: &str) -> Option<ParsedPollVote> {
    let v: VoteWireIn = serde_json::from_str(content.trim()).ok()?;
    if v.schema != "pacto.dashboard_poll.v1" || v.action != "vote" {
        return None;
    }
    if v.parent_id.trim().is_empty() || v.poll_id.trim().is_empty() {
        return None;
    }
    let ballot = if let Some(ids) = v.option_ids {
        if ids.is_empty() || ids.iter().any(|id| id.trim().is_empty()) {
            return None;
        }
        ParsedBallot::Ids(ids)
    } else if let Some(id) = v.option_id {
        let id = id.trim();
        if id.is_empty() {
            return None;
        }
        ParsedBallot::Legacy(id.to_string())
    } else {
        return None;
    };
    Some(ParsedPollVote {
        parent_id: v.parent_id,
        poll_id: v.poll_id,
        ballot,
    })
}

/// Try parse poll create announcement envelope.
pub fn try_parse_create_announce(content: &str) -> Option<DashboardPollAnnounceEnvelope> {
    let v: DashboardPollAnnounceEnvelope = serde_json::from_str(content.trim()).ok()?;
    if v.announce_type != "dashboard_poll_created" {
        return None;
    }
    if v.payload.parent_id.trim().is_empty()
        || v.payload.poll_id.trim().is_empty()
        || v.payload.title.trim().is_empty()
    {
        return None;
    }
    if !validate_options(&v.payload.options) {
        return None;
    }
    if rules_from_payload(&v.payload).is_err() {
        return None;
    }
    Some(v)
}

pub fn has_dashboard_poll_d_tag(tags: &Tags) -> bool {
    nostr_tags::d_content(&tags)
        .map(|c| c == DASHBOARD_POLL_D_TAG)
        .unwrap_or(false)
}

pub(crate) fn emit_poll_replica_updated(parent_id: &str, poll_id: Option<&str>) {
    if let Some(handle) = TAURI_APP.get() {
        let _ = handle.emit(
            "dashboard_poll_replica_updated",
            serde_json::json!({ "parent_id": parent_id, "poll_id": poll_id }),
        );
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PollCreateUpsert {
    InsertedNew,
    IdempotentSamePayload,
    IgnoredConflictingPayload,
}

/// First-create wins for metadata; idempotent same-hash replay.
pub fn db_insert_poll_create<R: Runtime>(
    handle: &AppHandle<R>,
    mls_group_id: &str,
    create_event_id: &str,
    created_at_ms: i64,
    created_by_npub: &str,
    payload: &DashboardPollCreatedPayload,
) -> Result<PollCreateUpsert, String> {
    let rules = rules_from_payload(payload)?;
    let conn = crate::account_manager::get_db_connection(handle)?;
    let res = (|| {
        let options_json =
            serde_json::to_string(&payload.options).map_err(|e| format!("options json: {}", e))?;
        let h = hash_poll_payload(&payload.title, &payload.description, &options_json, &rules);

        let existed: Option<String> = conn
            .query_row(
                "SELECT content_hash FROM dashboard_polls WHERE poll_id = ?1",
                [&payload.poll_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        if let Some(prev_hash) = existed {
            if prev_hash == h {
                return Ok(PollCreateUpsert::IdempotentSamePayload);
            }
            return Ok(PollCreateUpsert::IgnoredConflictingPayload);
        }

        conn.execute(
            r#"INSERT INTO dashboard_polls (
            poll_id, parent_id, announcements_group_id, title, description, options_json,
            created_at_ms, created_by_npub, create_event_id, content_hash,
            vote_method, rank_limit, max_selections
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)"#,
            rusqlite::params![
                &payload.poll_id,
                &payload.parent_id,
                mls_group_id,
                &payload.title,
                &payload.description,
                &options_json,
                created_at_ms,
                created_by_npub,
                create_event_id,
                &h,
                rules.method.as_str(),
                rank_limit_db(&rules),
                rules.max_selections.map(|n| n as i64),
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(PollCreateUpsert::InsertedNew)
    })();
    crate::account_manager::return_db_connection(conn);
    res
}

fn option_set(options: &[PollOptionWire]) -> HashSet<&str> {
    options.iter().map(|o| o.id.as_str()).collect()
}

fn validate_ballot(
    rules: &PollRules,
    option_ids: &[String],
    known: &HashSet<&str>,
    legacy: bool,
) -> Result<Vec<String>, String> {
    if option_ids.is_empty() {
        return Err("Invalid ballot".into());
    }
    let mut seen = HashSet::new();
    for id in option_ids {
        if id.is_empty() || !known.contains(id.as_str()) || !seen.insert(id.as_str()) {
            return Err("Invalid ballot".into());
        }
    }
    let n = option_ids.len();
    if legacy {
        if rules.method != VoteMethod::Single || n != 1 {
            return Err("Invalid ballot".into());
        }
        return Ok(option_ids.to_vec());
    }
    match rules.method {
        VoteMethod::Single => {
            if n != 1 {
                return Err("Invalid ballot".into());
            }
        }
        VoteMethod::Multi => {
            let cap = rules
                .max_selections
                .map(|c| c as usize)
                .unwrap_or(known.len());
            if n > cap {
                return Err("Invalid ballot".into());
            }
        }
        VoteMethod::Ranked => match rules.rank_limit {
            Some(RankLimit::All) => {
                if n != known.len() {
                    return Err("Invalid ballot".into());
                }
            }
            Some(RankLimit::Top(k)) => {
                if n > k as usize {
                    return Err("Invalid ballot".into());
                }
            }
            None => return Err("Invalid ballot".into()),
        },
    }
    Ok(option_ids.to_vec())
}

fn ballot_ids(ballot: &ParsedBallot) -> (Vec<String>, bool) {
    match ballot {
        ParsedBallot::Ids(ids) => (ids.clone(), false),
        ParsedBallot::Legacy(id) => (vec![id.clone()], true),
    }
}

enum BallotGate {
    Missing,
    Rejected,
    Ready(Vec<String>),
}

fn gate_ballot(
    conn: &rusqlite::Connection,
    parent_id: &str,
    poll_id: &str,
    ballot: &ParsedBallot,
) -> Result<BallotGate, String> {
    let row: Option<(String, String, String, Option<String>, Option<i64>)> = conn
        .query_row(
            "SELECT options_json, parent_id, vote_method, rank_limit, max_selections FROM dashboard_polls WHERE poll_id = ?1",
            [poll_id],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                ))
            },
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let Some((options_json, stored_parent, method, rank_limit, max_selections)) = row else {
        return Ok(BallotGate::Missing);
    };
    if stored_parent.trim() != parent_id.trim() {
        return Ok(BallotGate::Missing);
    }
    let options: Vec<PollOptionWire> =
        serde_json::from_str(&options_json).map_err(|e| e.to_string())?;
    let rules = rules_from_stored(
        &method,
        rank_limit.as_deref(),
        max_selections,
        options.len(),
    );
    let known = option_set(&options);
    let (ids, legacy) = ballot_ids(ballot);
    match validate_ballot(&rules, &ids, &known, legacy) {
        Ok(ids) => Ok(BallotGate::Ready(ids)),
        Err(_) => Ok(BallotGate::Rejected),
    }
}

fn score_ballots(
    rules: &PollRules,
    options: &[PollOptionWire],
    ballots: &[Vec<String>],
) -> Vec<PollOptionDto> {
    let mut weight: HashMap<&str, i64> = HashMap::new();
    let mut supporters: HashMap<&str, i64> = HashMap::new();
    let k = match rules.method {
        VoteMethod::Ranked => match rules.rank_limit {
            Some(RankLimit::Top(n)) => n as i64,
            Some(RankLimit::All) | None => options.len() as i64,
        },
        VoteMethod::Single | VoteMethod::Multi => 1,
    };
    for ballot in ballots {
        match rules.method {
            VoteMethod::Single | VoteMethod::Multi => {
                for id in ballot {
                    *weight.entry(id.as_str()).or_default() += 1;
                    *supporters.entry(id.as_str()).or_default() += 1;
                }
            }
            VoteMethod::Ranked => {
                for (i, id) in ballot.iter().enumerate() {
                    let pts = k - i as i64;
                    if pts > 0 {
                        *weight.entry(id.as_str()).or_default() += pts;
                    }
                    if i == 0 {
                        *supporters.entry(id.as_str()).or_default() += 1;
                    }
                }
            }
        }
    }
    let mut out: Vec<PollOptionDto> = options
        .iter()
        .map(|o| PollOptionDto {
            id: o.id.clone(),
            label: o.label.clone(),
            weight: weight.get(o.id.as_str()).copied().unwrap_or(0),
            supporters: supporters.get(o.id.as_str()).copied().unwrap_or(0),
        })
        .collect();
    out.sort_by(|a, b| {
        b.weight
            .cmp(&a.weight)
            .then_with(|| a.label.cmp(&b.label))
            .then_with(|| a.id.cmp(&b.id))
    });
    out
}

/// Last vote wins by `voted_at_ms`. `parent_id` must match the poll row (wire sanity).
pub fn db_apply_vote<R: Runtime>(
    handle: &AppHandle<R>,
    parent_id: &str,
    poll_id: &str,
    voter_npub: &str,
    ballot: &ParsedBallot,
    vote_event_id: &str,
    voted_at_ms: i64,
) -> Result<bool, String> {
    let conn = crate::account_manager::get_db_connection(handle)?;
    let res = (|| {
        let ready = match gate_ballot(&conn, parent_id, poll_id, ballot)? {
            BallotGate::Ready(ids) => ids,
            BallotGate::Missing | BallotGate::Rejected => return Ok(false),
        };
        let ballot_json = serde_json::to_string(&ready).map_err(|e| e.to_string())?;
        conn.execute(
            r#"INSERT INTO dashboard_poll_votes (poll_id, voter_npub, ballot_json, vote_event_id, voted_at_ms)
           VALUES (?1, ?2, ?3, ?4, ?5)
           ON CONFLICT(poll_id, voter_npub) DO UPDATE SET
             ballot_json = excluded.ballot_json,
             vote_event_id = excluded.vote_event_id,
             voted_at_ms = excluded.voted_at_ms
           WHERE excluded.voted_at_ms >= dashboard_poll_votes.voted_at_ms"#,
            rusqlite::params![poll_id, voter_npub, ballot_json, vote_event_id, voted_at_ms],
        )
        .map_err(|e| e.to_string())?;
        Ok(true)
    })();
    crate::account_manager::return_db_connection(conn);
    res
}

#[derive(Debug, Serialize)]
pub struct DashboardPollDto {
    pub id: String,
    pub parent_id: String,
    pub title: String,
    pub description: String,
    pub options: Vec<PollOptionDto>,
    pub created_at_ms: i64,
    pub created_by_npub: String,
    pub vote_method: String,
    pub rank_limit: Option<RankLimitWire>,
    pub max_selections: Option<u32>,
}

#[derive(Debug, Serialize)]
pub struct PollOptionDto {
    pub id: String,
    pub label: String,
    pub weight: i64,
    pub supporters: i64,
}

fn dto_rank_limit(rules: &PollRules) -> Option<RankLimitWire> {
    match rules.rank_limit {
        Some(RankLimit::All) => Some(RankLimitWire::All("all".into())),
        Some(RankLimit::Top(n)) => Some(RankLimitWire::N(n)),
        None => None,
    }
}

#[tauri::command]
pub async fn list_dashboard_polls<R: Runtime>(
    handle: AppHandle<R>,
    parent_id: String,
) -> Result<Vec<DashboardPollDto>, String> {
    let conn = crate::account_manager::get_db_connection(&handle)?;
    let rows: Vec<(
        String,
        String,
        String,
        String,
        String,
        i64,
        String,
        String,
        Option<String>,
        Option<i64>,
    )> = {
        let mut stmt = conn
            .prepare(
                r#"SELECT p.poll_id, p.parent_id, p.title, p.description, p.options_json,
                          p.created_at_ms, p.created_by_npub, p.vote_method, p.rank_limit, p.max_selections
               FROM dashboard_polls p
               WHERE p.parent_id = ?1
               ORDER BY p.created_at_ms ASC"#,
            )
            .map_err(|e| e.to_string())?;
        let mapped = stmt
            .query_map([&parent_id], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, String>(4)?,
                    row.get::<_, i64>(5)?,
                    row.get::<_, String>(6)?,
                    row.get::<_, String>(7)?,
                    row.get::<_, Option<String>>(8)?,
                    row.get::<_, Option<i64>>(9)?,
                ))
            })
            .map_err(|e| e.to_string())?;
        mapped.filter_map(|r| r.ok()).collect()
    };

    let mut out = Vec::new();
    for (
        poll_id,
        parent_id,
        title,
        description,
        options_json,
        created_at_ms,
        created_by_npub,
        vote_method,
        rank_limit,
        max_selections,
    ) in rows
    {
        let opts: Vec<PollOptionWire> =
            serde_json::from_str(&options_json).map_err(|e| e.to_string())?;
        let rules = rules_from_stored(
            &vote_method,
            rank_limit.as_deref(),
            max_selections,
            opts.len(),
        );
        let ballot_rows: Vec<String> = {
            let mut vstmt = conn
                .prepare("SELECT ballot_json FROM dashboard_poll_votes WHERE poll_id = ?1")
                .map_err(|e| e.to_string())?;
            let vmapped = vstmt
                .query_map([&poll_id], |row| row.get::<_, String>(0))
                .map_err(|e| e.to_string())?;
            vmapped.filter_map(|r| r.ok()).collect()
        };
        let mut ballots = Vec::new();
        for raw in ballot_rows {
            if let Ok(ids) = serde_json::from_str::<Vec<String>>(&raw) {
                if !ids.is_empty() {
                    ballots.push(ids);
                }
            }
        }
        let options = score_ballots(&rules, &opts, &ballots);
        out.push(DashboardPollDto {
            id: poll_id,
            parent_id,
            title,
            description,
            options,
            created_at_ms,
            created_by_npub,
            vote_method: rules.method.as_str().to_string(),
            rank_limit: dto_rank_limit(&rules),
            max_selections: rules.max_selections,
        });
    }
    crate::account_manager::return_db_connection(conn);
    Ok(out)
}

#[derive(Debug, Deserialize)]
pub struct SendPollOptionInput {
    pub id: String,
    pub label: String,
}

#[tauri::command]
pub async fn send_dashboard_poll_create<R: Runtime>(
    handle: AppHandle<R>,
    mls_group_id: String,
    parent_id: String,
    poll_id: String,
    title: String,
    description: String,
    options: Vec<SendPollOptionInput>,
    vote_method: Option<String>,
    rank_limit: Option<String>,
    max_selections: Option<u32>,
) -> Result<(), String> {
    crate::migration::require_key_derivation_version_2_on_handle(&handle)?;
    if !crate::db::side_effect_parent_matches_chat(&mls_group_id, &parent_id) {
        return Err("squad_records_wrong_group".into());
    }
    if title.trim().is_empty() {
        return Err("Title required".into());
    }
    let opts: Vec<PollOptionWire> = options
        .into_iter()
        .map(|o| PollOptionWire {
            id: o.id,
            label: o.label,
        })
        .collect();
    if !validate_options(&opts) {
        return Err("At least two non-empty options required".into());
    }

    let mut payload = DashboardPollCreatedPayload {
        parent_id: parent_id.clone(),
        poll_id: poll_id.clone(),
        title: title.clone(),
        description: description.clone(),
        options: opts,
        vote_method,
        rank_limit: rank_limit_arg(rank_limit)?,
        max_selections,
    };
    let rules = rules_from_payload(&payload)?;
    stamp_rules(&mut payload, &rules);

    let client = get_nostr_client()?;
    let signer = client.signer().await.map_err(|e| e.to_string())?;
    let pk = signer.get_public_key().await.map_err(|e| e.to_string())?;

    let envelope = DashboardPollAnnounceEnvelope {
        announce_type: "dashboard_poll_created".into(),
        payload,
    };
    let content = serde_json::to_string(&envelope).map_err(|e| e.to_string())?;

    let final_time = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap();
    let ms = (final_time.as_millis() % 1000) as u64;

    let rumor = EventBuilder::new(Kind::ApplicationSpecificData, &content)
        .tag(nostr_tags::d_tag([DASHBOARD_POLL_D_TAG]))
        .tag(nostr_tags::custom_tag("parent", [&parent_id]))
        .tag(nostr_tags::custom_tag("poll", [&poll_id]))
        .tag(nostr_tags::custom_tag("pacto_bucket", ["announcements"]))
        .tag(nostr_tags::custom_tag("ms", [ms.to_string()]));

    let built = rumor.build(pk);
    let create_hex = built
        .id
        .ok_or_else(|| "poll create rumor id missing".to_string())?;
    let create_id = create_hex.to_hex();
    crate::mls::send_mls_message(&mls_group_id, built, None).await?;

    let created_by = pk.to_bech32().map_err(|e| e.to_string())?;
    let at_ms = final_time.as_millis() as i64;
    let _ = db_insert_poll_create(
        &handle,
        &mls_group_id,
        &create_id,
        at_ms,
        &created_by,
        &envelope.payload,
    )?;

    emit_poll_replica_updated(&parent_id, Some(&poll_id));

    if let Some(h) = TAURI_APP.get() {
        let msg = Message {
            id: create_id.clone(),
            content: content.clone(),
            replied_to: String::new(),
            replied_to_content: None,
            replied_to_npub: None,
            replied_to_has_attachment: None,
            preview_metadata: None,
            attachments: vec![],
            reactions: vec![],
            at: at_ms as u64,
            pending: false,
            failed: false,
            mine: true,
            npub: Some(created_by.clone()),
            wrapper_event_id: None,
            edited: false,
            edit_history: None,
            rumor_kind: Some(event_kind::APPLICATION_SPECIFIC),
            virtual_bucket: Some("announcements".to_string()),
        };
        let was_added = {
            let mut state = crate::STATE.lock().await;
            state.add_message_to_chat(&mls_group_id, msg.clone())
        };
        if was_added {
            let _ = db::save_message(h.clone(), &mls_group_id, &msg).await;
            let _ = h.emit(
                "mls_message_new",
                serde_json::json!({ "group_id": mls_group_id, "message": msg }),
            );
        }
    }

    Ok(())
}

fn outgoing_ids(option_ids: &[String]) -> Result<Vec<String>, String> {
    if option_ids.is_empty() {
        return Err("Invalid ballot".into());
    }
    let mut seen = HashSet::new();
    for id in option_ids {
        if id.trim().is_empty() || !seen.insert(id.as_str()) {
            return Err("Invalid ballot".into());
        }
    }
    Ok(option_ids.to_vec())
}

#[tauri::command]
pub async fn send_dashboard_poll_vote<R: Runtime>(
    handle: AppHandle<R>,
    mls_group_id: String,
    parent_id: String,
    poll_id: String,
    option_ids: Vec<String>,
) -> Result<(), String> {
    crate::migration::require_key_derivation_version_2_on_handle(&handle)?;
    if !crate::db::side_effect_parent_matches_chat(&mls_group_id, &parent_id) {
        return Err("squad_records_wrong_group".into());
    }
    let ids = outgoing_ids(&option_ids)?;
    let ballot = ParsedBallot::Ids(ids.clone());
    let conn = crate::account_manager::get_db_connection(&handle)?;
    let gate = gate_ballot(&conn, &parent_id, &poll_id, &ballot);
    crate::account_manager::return_db_connection(conn);
    let ids = match gate? {
        BallotGate::Rejected => return Err("Invalid ballot".into()),
        BallotGate::Missing => ids,
        BallotGate::Ready(checked) => checked,
    };

    let client = get_nostr_client()?;
    let signer = client.signer().await.map_err(|e| e.to_string())?;
    let pk = signer.get_public_key().await.map_err(|e| e.to_string())?;

    let wire = VoteWireOut {
        schema: "pacto.dashboard_poll.v1",
        action: "vote",
        parent_id: &parent_id,
        poll_id: &poll_id,
        option_ids: &ids,
    };
    let content = serde_json::to_string(&wire).map_err(|e| e.to_string())?;

    let final_time = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap();
    let ms = (final_time.as_millis() % 1000) as u64;

    let rumor = EventBuilder::new(Kind::ApplicationSpecificData, &content)
        .tag(nostr_tags::d_tag([DASHBOARD_POLL_D_TAG]))
        .tag(nostr_tags::custom_tag("parent", [&parent_id]))
        .tag(nostr_tags::custom_tag("poll", [&poll_id]))
        .tag(nostr_tags::custom_tag("pacto_bucket", ["polls"]))
        .tag(nostr_tags::custom_tag("ms", [ms.to_string()]));

    let built = rumor.build(pk);
    let vote_id = built.id.ok_or("rumor id missing")?.to_hex();
    crate::mls::send_mls_message(&mls_group_id, built, None).await?;

    let voter = pk.to_bech32().map_err(|e| e.to_string())?;
    let voted_at = final_time.as_millis() as i64;
    let stored = db_apply_vote(
        &handle,
        &parent_id,
        &poll_id,
        &voter,
        &ParsedBallot::Ids(ids),
        &vote_id,
        voted_at,
    )?;
    if stored {
        emit_poll_replica_updated(&parent_id, Some(&poll_id));
    }
    Ok(())
}

struct StoredPoll {
    poll_id: String,
    announcements_group_id: String,
    title: String,
    description: String,
    options: Vec<PollOptionWire>,
    created_by_npub: String,
    rules: PollRules,
}

fn should_relay_poll_create(created_by: &str, me: &str) -> bool {
    !created_by.is_empty() && created_by == me
}

fn load_polls_and_my_votes(
    conn: &rusqlite::Connection,
    parent_id: &str,
    voter_npub: &str,
) -> Result<(Vec<StoredPoll>, Vec<(String, Vec<String>)>), String> {
    let mut stmt = conn
        .prepare(
            "SELECT poll_id, announcements_group_id, title, description, options_json, created_by_npub, vote_method, rank_limit, max_selections FROM dashboard_polls WHERE parent_id = ?1 ORDER BY created_at_ms ASC",
        )
        .map_err(|e| e.to_string())?;
    let polls = stmt
        .query_map([parent_id], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, String>(4)?,
                row.get::<_, String>(5)?,
                row.get::<_, String>(6)?,
                row.get::<_, Option<String>>(7)?,
                row.get::<_, Option<i64>>(8)?,
            ))
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let mut stored = Vec::with_capacity(polls.len());
    for (
        poll_id,
        announcements_group_id,
        title,
        description,
        options_json,
        created_by_npub,
        vote_method,
        rank_limit,
        max_selections,
    ) in polls
    {
        let options: Vec<PollOptionWire> =
            serde_json::from_str(&options_json).map_err(|e| e.to_string())?;
        let rules = rules_from_stored(
            &vote_method,
            rank_limit.as_deref(),
            max_selections,
            options.len(),
        );
        stored.push(StoredPoll {
            poll_id,
            announcements_group_id,
            title,
            description,
            options,
            created_by_npub,
            rules,
        });
    }
    let mut votes = conn
        .prepare(
            "SELECT v.poll_id, v.ballot_json FROM dashboard_poll_votes v
             JOIN dashboard_polls p ON p.poll_id = v.poll_id
             WHERE p.parent_id = ?1 AND v.voter_npub = ?2",
        )
        .map_err(|e| e.to_string())?;
    let mine = votes
        .query_map([parent_id, voter_npub], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let mut parsed = Vec::new();
    for (poll_id, ballot_json) in mine {
        let Ok(ids) = serde_json::from_str::<Vec<String>>(&ballot_json) else {
            continue;
        };
        if ids.is_empty() {
            continue;
        }
        parsed.push((poll_id, ids));
    }
    Ok((stored, parsed))
}

fn payload_for_stored(parent_id: &str, poll: &StoredPoll) -> DashboardPollCreatedPayload {
    let mut payload = DashboardPollCreatedPayload {
        parent_id: parent_id.to_string(),
        poll_id: poll.poll_id.clone(),
        title: poll.title.clone(),
        description: poll.description.clone(),
        options: poll.options.clone(),
        vote_method: None,
        rank_limit: None,
        max_selections: None,
    };
    stamp_rules(&mut payload, &poll.rules);
    payload
}

async fn send_poll_create_rumor(
    pk: &PublicKey,
    parent_id: &str,
    poll: &StoredPoll,
) -> Result<(), String> {
    let envelope = DashboardPollAnnounceEnvelope {
        announce_type: "dashboard_poll_created".into(),
        payload: payload_for_stored(parent_id, poll),
    };
    let content = serde_json::to_string(&envelope).map_err(|e| e.to_string())?;
    let ms = (std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_millis()
        % 1000) as u64;
    let rumor = EventBuilder::new(Kind::ApplicationSpecificData, &content)
        .tag(nostr_tags::d_tag([DASHBOARD_POLL_D_TAG]))
        .tag(nostr_tags::custom_tag("parent", [parent_id]))
        .tag(nostr_tags::custom_tag("poll", [poll.poll_id.as_str()]))
        .tag(nostr_tags::custom_tag("pacto_bucket", ["announcements"]))
        .tag(nostr_tags::custom_tag("ms", [ms.to_string()]))
        .build(*pk);
    crate::mls::send_mls_message(parent_id, rumor, None).await
}

async fn send_poll_vote_rumor(
    pk: &PublicKey,
    parent_id: &str,
    poll_id: &str,
    option_ids: &[String],
) -> Result<(), String> {
    let wire = VoteWireOut {
        schema: "pacto.dashboard_poll.v1",
        action: "vote",
        parent_id,
        poll_id,
        option_ids,
    };
    let content = serde_json::to_string(&wire).map_err(|e| e.to_string())?;
    let ms = (std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_millis()
        % 1000) as u64;
    let rumor = EventBuilder::new(Kind::ApplicationSpecificData, &content)
        .tag(nostr_tags::d_tag([DASHBOARD_POLL_D_TAG]))
        .tag(nostr_tags::custom_tag("parent", [parent_id]))
        .tag(nostr_tags::custom_tag("poll", [poll_id]))
        .tag(nostr_tags::custom_tag("pacto_bucket", ["polls"]))
        .tag(nostr_tags::custom_tag("ms", [ms.to_string()]))
        .build(*pk);
    crate::mls::send_mls_message(parent_id, rumor, None).await
}

/// Re-send this member's polls and votes. Does not rewrite the local replica.
pub(crate) async fn relay_stored_polls<R: Runtime>(
    handle: &AppHandle<R>,
    parent_id: &str,
) -> Result<(), String> {
    let client = get_nostr_client()?;
    let signer = client.signer().await.map_err(|e| e.to_string())?;
    let pk = signer.get_public_key().await.map_err(|e| e.to_string())?;
    let me = pk.to_bech32().map_err(|e| e.to_string())?;
    let conn = crate::account_manager::get_db_connection(handle)?;
    let loaded = load_polls_and_my_votes(&conn, parent_id, &me);
    crate::account_manager::return_db_connection(conn);
    let (polls, votes) = loaded?;
    let mut failed = false;
    let mut live = std::collections::HashSet::new();
    for poll in polls {
        if !crate::db::side_effect_parent_matches_chat(&poll.announcements_group_id, parent_id) {
            continue;
        }
        live.insert(poll.poll_id.clone());
        if !should_relay_poll_create(&poll.created_by_npub, &me) {
            continue;
        }
        if let Err(e) = send_poll_create_rumor(&pk, parent_id, &poll).await {
            eprintln!("[tools-sync] poll create relay failed: {e}");
            failed = true;
        }
    }
    for (poll_id, option_ids) in votes {
        if !live.contains(&poll_id) {
            continue;
        }
        if let Err(e) = send_poll_vote_rumor(&pk, parent_id, &poll_id, &option_ids).await {
            eprintln!("[tools-sync] poll vote relay failed: {e}");
            failed = true;
        }
    }
    if failed {
        Err("squad poll relay incomplete".into())
    } else {
        Ok(())
    }
}

/// Catch-up: republish polls, events, and docs on the announcements group.
#[tauri::command]
pub async fn republish_squad_tools<R: Runtime>(
    handle: AppHandle<R>,
    parent_id: String,
) -> Result<(), String> {
    let parent_id = parent_id.trim().to_string();
    if parent_id.is_empty() {
        return Err("parent id required".into());
    }
    relay_stored_polls(&handle, &parent_id).await?;
    crate::squad_event::relay_stored_events(&handle, &parent_id).await?;
    crate::squad_doc::relay_stored_docs(&handle, &parent_id).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_options() -> Vec<PollOptionWire> {
        vec![
            PollOptionWire {
                id: "a".into(),
                label: "A".into(),
            },
            PollOptionWire {
                id: "b".into(),
                label: "B".into(),
            },
            PollOptionWire {
                id: "c".into(),
                label: "C".into(),
            },
        ]
    }

    fn ids(options: &[PollOptionWire]) -> HashSet<&str> {
        option_set(options)
    }

    fn create_json(extra: &str) -> String {
        format!(
            r#"{{"type":"dashboard_poll_created","payload":{{"parent_id":"p","poll_id":"poll","title":"T","options":[{{"id":"a","label":"A"}},{{"id":"b","label":"B"}}]{extra}}}}}"#
        )
    }

    #[test]
    fn plain_single_hash_matches_title_description_options() {
        let options_json = r#"[{"id":"a","label":"A"}]"#;
        let got = hash_poll_payload("T", "D", options_json, &PollRules::plain_single());
        let mut hasher = Sha256::new();
        hasher.update(b"T");
        hasher.update(b"|");
        hasher.update(b"D");
        hasher.update(b"|");
        hasher.update(options_json.as_bytes());
        assert_eq!(got, format!("{:x}", hasher.finalize()));
    }

    #[test]
    fn ranked_hash_differs_from_plain_single() {
        let options_json = r#"[{"id":"a","label":"A"}]"#;
        let plain = hash_poll_payload("T", "D", options_json, &PollRules::plain_single());
        let ranked = hash_poll_payload(
            "T",
            "D",
            options_json,
            &PollRules {
                method: VoteMethod::Ranked,
                rank_limit: Some(RankLimit::All),
                max_selections: None,
            },
        );
        assert_ne!(plain, ranked);
    }

    #[test]
    fn missing_vote_method_parses_as_single() {
        let env = try_parse_create_announce(&create_json("")).unwrap();
        assert!(rules_from_payload(&env.payload).unwrap().is_plain_single());
    }

    #[test]
    fn unknown_vote_method_without_extras_is_single() {
        let env = try_parse_create_announce(&create_json(r#","vote_method":"nope""#)).unwrap();
        assert!(rules_from_payload(&env.payload).unwrap().is_plain_single());
    }

    #[test]
    fn ranked_top_one_is_rejected() {
        let raw = create_json(r#","vote_method":"ranked","rank_limit":1"#);
        assert!(try_parse_create_announce(&raw).is_none());
    }

    #[test]
    fn vote_parser_accepts_legacy_id_and_option_ids() {
        let legacy = try_parse_vote(
            r#"{"schema":"pacto.dashboard_poll.v1","action":"vote","parent_id":"p","poll_id":"poll","option_id":"a"}"#,
        )
        .unwrap();
        assert_eq!(legacy.ballot, ParsedBallot::Legacy("a".into()));

        let ids = try_parse_vote(
            r#"{"schema":"pacto.dashboard_poll.v1","action":"vote","parent_id":"p","poll_id":"poll","option_id":"a","option_ids":["b","c"]}"#,
        )
        .unwrap();
        assert_eq!(ids.ballot, ParsedBallot::Ids(vec!["b".into(), "c".into()]));
        assert!(try_parse_vote(
            r#"{"schema":"pacto.dashboard_poll.v1","action":"vote","parent_id":"p","poll_id":"poll"}"#
        )
        .is_none());
    }

    #[test]
    fn legacy_option_id_is_only_valid_on_single() {
        let options = sample_options();
        let known = ids(&options);
        assert!(validate_ballot(&PollRules::plain_single(), &["a".into()], &known, true).is_ok());
        let multi = PollRules {
            method: VoteMethod::Multi,
            rank_limit: None,
            max_selections: None,
        };
        assert!(validate_ballot(&multi, &["a".into()], &known, true).is_err());
    }

    #[test]
    fn multi_cap_and_duplicates() {
        let options = sample_options();
        let known = ids(&options);
        let capped = PollRules {
            method: VoteMethod::Multi,
            rank_limit: None,
            max_selections: Some(2),
        };
        assert!(validate_ballot(&capped, &["a".into(), "b".into()], &known, false).is_ok());
        assert!(validate_ballot(
            &capped,
            &["a".into(), "b".into(), "c".into()],
            &known,
            false
        )
        .is_err());
        assert!(validate_ballot(&capped, &["a".into(), "a".into()], &known, false).is_err());
        let open = PollRules {
            method: VoteMethod::Multi,
            rank_limit: None,
            max_selections: None,
        };
        assert!(
            validate_ballot(&open, &["a".into(), "b".into(), "c".into()], &known, false).is_ok()
        );
    }

    #[test]
    fn rank_all_requires_full_order_and_top_n_allows_partial() {
        let options = sample_options();
        let known = ids(&options);
        let all = PollRules {
            method: VoteMethod::Ranked,
            rank_limit: Some(RankLimit::All),
            max_selections: None,
        };
        assert!(
            validate_ballot(&all, &["a".into(), "c".into(), "b".into()], &known, false).is_ok()
        );
        assert!(validate_ballot(&all, &["a".into(), "b".into()], &known, false).is_err());
        let top = PollRules {
            method: VoteMethod::Ranked,
            rank_limit: Some(RankLimit::Top(2)),
            max_selections: None,
        };
        assert!(validate_ballot(&top, &["b".into()], &known, false).is_ok());
        assert!(
            validate_ballot(&top, &["a".into(), "b".into(), "c".into()], &known, false).is_err()
        );
    }

    #[test]
    fn borda_top_three_scores_three_two_one_and_partial_favorite_keeps_k() {
        let options: Vec<PollOptionWire> = (0..10)
            .map(|i| PollOptionWire {
                id: format!("o{i}"),
                label: format!("L{i:02}"),
            })
            .collect();
        let rules = PollRules {
            method: VoteMethod::Ranked,
            rank_limit: Some(RankLimit::Top(3)),
            max_selections: None,
        };
        let full = score_ballots(
            &rules,
            &options,
            &[vec!["o0".into(), "o1".into(), "o2".into()]],
        );
        let weight =
            |rows: &[PollOptionDto], id: &str| rows.iter().find(|r| r.id == id).unwrap().weight;
        let supporters =
            |rows: &[PollOptionDto], id: &str| rows.iter().find(|r| r.id == id).unwrap().supporters;
        assert_eq!(weight(&full, "o0"), 3);
        assert_eq!(weight(&full, "o1"), 2);
        assert_eq!(weight(&full, "o2"), 1);
        assert_eq!(weight(&full, "o3"), 0);
        assert_eq!(supporters(&full, "o0"), 1);
        assert_eq!(supporters(&full, "o1"), 0);

        let partial = score_ballots(&rules, &options, &[vec!["o4".into()]]);
        assert_eq!(weight(&partial, "o4"), 3);
        assert_eq!(supporters(&partial, "o4"), 1);
        assert_eq!(weight(&partial, "o0"), 0);
    }

    #[test]
    fn results_sort_by_weight_then_label() {
        let options = vec![
            PollOptionWire {
                id: "a".into(),
                label: "Alpha".into(),
            },
            PollOptionWire {
                id: "b".into(),
                label: "Beta".into(),
            },
        ];
        let rules = PollRules {
            method: VoteMethod::Multi,
            rank_limit: None,
            max_selections: None,
        };
        let rows = score_ballots(
            &rules,
            &options,
            &[vec!["b".into()], vec!["b".into()], vec!["a".into()]],
        );
        assert_eq!(rows[0].id, "b");
        assert_eq!(rows[0].weight, 2);
        assert_eq!(rows[0].supporters, 2);
        assert_eq!(rows[1].id, "a");
        assert_eq!(rows[1].weight, 1);
    }

    #[test]
    fn relay_plan_skips_non_creator() {
        assert!(!should_relay_poll_create("npub1alice", "npub1bob"));
        assert!(should_relay_poll_create("npub1alice", "npub1alice"));
        assert!(!should_relay_poll_create("", "npub1alice"));
    }
}
