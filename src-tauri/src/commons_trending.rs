//! Local Commons tag trending (7-day window, LRU 500 tags).

use rusqlite::{params, Connection};
use serde::Deserialize;
use std::collections::HashSet;
use std::sync::OnceLock;

use crate::commons::normalize_commons_tag;

const TRENDING_WINDOW_SECS: i64 = 7 * 24 * 3600;
const TRENDING_MIN_PUBKEYS: i64 = 3;
const TRENDING_LIST_CAP: usize = 10;
const TRENDING_TAG_LRU_CAP: usize = 500;
const PACTO_REGION_LABEL: &str = "pacto.region";

#[derive(Deserialize)]
struct FeaturedFile {
    hidden: Vec<String>,
}

fn hidden_slugs() -> &'static HashSet<String> {
    static HIDDEN: OnceLock<HashSet<String>> = OnceLock::new();
    HIDDEN.get_or_init(|| {
        const RAW: &str = include_str!("../../src/lib/commons/featured-topics.json");
        let parsed: FeaturedFile =
            serde_json::from_str(RAW).unwrap_or(FeaturedFile { hidden: vec![] });
        parsed.hidden.into_iter().map(|s| s.to_lowercase()).collect()
    })
}

fn skip_trending_tag(tag: &str) -> bool {
    tag == "new" || tag == PACTO_REGION_LABEL || hidden_slugs().contains(tag)
}

pub fn record_trending_tags(conn: &Connection, pubkey_hex: &str, created_at: i64, tags: &[String]) {
    for raw in tags {
        let Some(tag) = normalize_commons_tag(raw) else {
            continue;
        };
        if skip_trending_tag(&tag) {
            continue;
        }
        let _ = conn.execute(
            r#"INSERT INTO commons_tag_trending (tag, pubkey, last_event_at, event_count)
               VALUES (?1, ?2, ?3, 1)
               ON CONFLICT(tag, pubkey) DO UPDATE SET
                 last_event_at = MAX(commons_tag_trending.last_event_at, excluded.last_event_at),
                 event_count = commons_tag_trending.event_count + 1"#,
            params![tag, pubkey_hex, created_at],
        );
    }
    prune_trending_lru(conn);
}

fn prune_trending_lru(conn: &Connection) {
    let Ok(distinct): Result<i64, _> =
        conn.query_row("SELECT COUNT(DISTINCT tag) FROM commons_tag_trending", [], |r| r.get(0))
    else {
        return;
    };
    if distinct <= TRENDING_TAG_LRU_CAP as i64 {
        return;
    }
    let overflow = distinct - TRENDING_TAG_LRU_CAP as i64;
    let to_drop: Vec<String> = {
        let Ok(mut stmt) = conn.prepare(
            r#"SELECT tag FROM (
                 SELECT tag, MIN(last_event_at) AS oldest
                 FROM commons_tag_trending
                 GROUP BY tag
                 ORDER BY oldest ASC
                 LIMIT ?1
               )"#,
        ) else {
            return;
        };
        let Ok(rows) = stmt.query_map(params![overflow], |r| r.get::<_, String>(0)) else {
            return;
        };
        rows.filter_map(|r| r.ok()).collect()
    };
    for tag in to_drop {
        let _ = conn.execute("DELETE FROM commons_tag_trending WHERE tag = ?1", params![tag]);
    }
}

pub fn list_trending_tags(conn: &Connection, now: i64) -> Result<Vec<String>, String> {
    let since = now.saturating_sub(TRENDING_WINDOW_SECS);
    let mut stmt = conn
        .prepare(
            r#"SELECT tag
               FROM commons_tag_trending
               WHERE last_event_at >= ?1
               GROUP BY tag
               HAVING COUNT(DISTINCT pubkey) >= ?2
               ORDER BY COUNT(DISTINCT pubkey) DESC, SUM(event_count) DESC, tag ASC
               LIMIT ?3"#,
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![since, TRENDING_MIN_PUBKEYS, TRENDING_LIST_CAP as i64], |r| {
            r.get::<_, String>(0)
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows {
        let tag = row.map_err(|e| e.to_string())?;
        if skip_trending_tag(&tag) {
            continue;
        }
        out.push(tag);
    }
    Ok(out)
}

pub fn distinct_trending_tag_count(conn: &Connection) -> Result<i64, String> {
    conn.query_row("SELECT COUNT(DISTINCT tag) FROM commons_tag_trending", [], |r| r.get(0))
        .map_err(|e| e.to_string())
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

    fn rec(conn: &Connection, tag: &str, pubkey: &str, at: i64) {
        record_trending_tags(conn, pubkey, at, &[tag.to_string()]);
    }

    #[test]
    fn needs_three_distinct_pubkeys() {
        let c = conn();
        let now = 1_700_000_000;
        rec(&c, "neo", "pk1", now);
        rec(&c, "neo", "pk2", now);
        assert!(list_trending_tags(&c, now).unwrap().is_empty());
        rec(&c, "neo", "pk3", now);
        assert_eq!(list_trending_tags(&c, now).unwrap(), vec!["neo".to_string()]);
    }

    #[test]
    fn ten_events_from_one_pubkey_count_once() {
        let c = conn();
        let now = 1_700_000_000;
        for _ in 0..10 {
            rec(&c, "dao", "only", now);
        }
        rec(&c, "dao", "two", now);
        rec(&c, "dao", "three", now);
        assert_eq!(list_trending_tags(&c, now).unwrap(), vec!["dao".to_string()]);
    }

    #[test]
    fn events_older_than_seven_days_ignored() {
        let c = conn();
        let now = 1_700_000_000;
        let old = now - TRENDING_WINDOW_SECS - 10;
        rec(&c, "art", "pk1", old);
        rec(&c, "art", "pk2", old);
        rec(&c, "art", "pk3", old);
        assert!(list_trending_tags(&c, now).unwrap().is_empty());
    }

    #[test]
    fn hidden_and_reserved_excluded() {
        let c = conn();
        let now = 1_700_000_000;
        for pk in ["a", "b", "c"] {
            rec(&c, "new", pk, now);
            rec(&c, "pacto.region", pk, now);
        }
        assert!(list_trending_tags(&c, now).unwrap().is_empty());
    }

    #[test]
    fn lru_caps_at_500_tags() {
        let c = conn();
        let now = 1_700_000_000;
        for i in 0..10_000 {
            rec(&c, &format!("t{i}"), "pk", now + i as i64);
        }
        let n = distinct_trending_tag_count(&c).unwrap();
        assert_eq!(n, TRENDING_TAG_LRU_CAP as i64);
    }
}
