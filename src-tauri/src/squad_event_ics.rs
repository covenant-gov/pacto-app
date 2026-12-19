//! Local RFC 5545 `.ics` text for squad event export (no RRULE; one VEVENT per row).

use std::fs::OpenOptions;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};

use chrono::{TimeZone, Utc};

use crate::squad_event::{err, EventStatus, Place, KIND_ALL_DAY, KIND_TIMED};

const ICS_BASENAME: &str = "pacto-calendar";
const ICS_EXT: &str = "ics";
const ICS_MAX_SUFFIX: u32 = 100;
const UID_HOST: &str = "pacto.local";
const PRODID: &str = "-//Pacto//Squad Calendar//EN";

/// Fields needed to emit one VEVENT.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct IcsExportEvent {
    pub id: String,
    pub title: String,
    pub summary: String,
    pub location: String,
    pub place: Place,
    pub kind: u16,
    pub start_unix: Option<i64>,
    pub end_unix: Option<i64>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub start_tzid: String,
    pub status: EventStatus,
    pub updated_at_ms: i64,
}

/// True when any offline row has a non-empty location (UI must confirm before write).
pub fn needs_offline_location_confirm(events: &[IcsExportEvent]) -> bool {
    events.iter().any(|e| {
        e.place == Place::Offline && !e.location.trim().is_empty()
    })
}

/// Refuse export when offline addresses would be omitted without confirm.
pub fn ensure_location_policy(
    events: &[IcsExportEvent],
    include_locations: bool,
) -> Result<(), String> {
    if !include_locations && needs_offline_location_confirm(events) {
        return Err(err::ICS_OFFLINE_LOCATION_CONFIRM.to_string());
    }
    Ok(())
}

/// Escape TEXT property values per RFC 5545.
pub fn escape_text(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for ch in value.chars() {
        match ch {
            '\\' => out.push_str("\\\\"),
            ';' => out.push_str("\\;"),
            ',' => out.push_str("\\,"),
            '\n' => out.push_str("\\n"),
            '\r' => {}
            c => out.push(c),
        }
    }
    out
}

fn fold_line(line: &str) -> String {
    // RFC 5545 §3.1: lines SHOULD be folded at 75 octets; keep simple UTF-8 char folds.
    const LIMIT: usize = 75;
    if line.len() <= LIMIT {
        return line.to_string();
    }
    let mut out = String::with_capacity(line.len() + line.len() / LIMIT);
    let mut rest = line;
    let first = rest.chars().take(LIMIT).collect::<String>();
    let first_len = first.len();
    out.push_str(&first);
    rest = &rest[first_len..];
    while !rest.is_empty() {
        out.push_str("\r\n ");
        let chunk = rest.chars().take(LIMIT - 1).collect::<String>();
        let chunk_len = chunk.len();
        out.push_str(&chunk);
        rest = &rest[chunk_len..];
    }
    out
}

fn push_prop(out: &mut String, line: &str) {
    out.push_str(&fold_line(line));
    out.push_str("\r\n");
}

fn format_utc_stamp(ms: i64) -> String {
    let secs = ms.div_euclid(1000);
    Utc.timestamp_opt(secs, 0)
        .single()
        .unwrap_or_else(|| Utc.timestamp_opt(0, 0).single().expect("epoch"))
        .format("%Y%m%dT%H%M%SZ")
        .to_string()
}

fn format_local_from_unix(unix: i64, tzid: &str) -> Result<String, String> {
    let zone: chrono_tz::Tz = tzid
        .parse()
        .map_err(|_| err::INVALID_ZONE.to_string())?;
    let dt = chrono::DateTime::from_timestamp(unix, 0).ok_or(err::INVALID_TIME)?;
    Ok(dt
        .with_timezone(&zone)
        .format("%Y%m%dT%H%M%S")
        .to_string())
}

fn format_date_value(date: &str) -> Result<String, String> {
    let d = chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d")
        .map_err(|_| err::INVALID_TIME.to_string())?;
    Ok(d.format("%Y%m%d").to_string())
}

fn append_vevent(out: &mut String, event: &IcsExportEvent, include_locations: bool) -> Result<(), String> {
    push_prop(out, "BEGIN:VEVENT");
    push_prop(out, &format!("UID:{}@{}", event.id, UID_HOST));
    push_prop(out, &format!("DTSTAMP:{}", format_utc_stamp(event.updated_at_ms)));
    push_prop(out, &format!("SUMMARY:{}", escape_text(&event.title)));
    if !event.summary.trim().is_empty() {
        push_prop(
            out,
            &format!("DESCRIPTION:{}", escape_text(&event.summary)),
        );
    }
    if include_locations && !event.location.trim().is_empty() {
        push_prop(
            out,
            &format!("LOCATION:{}", escape_text(&event.location)),
        );
    }
    if event.status == EventStatus::Cancelled {
        push_prop(out, "STATUS:CANCELLED");
    }

    match event.kind {
        KIND_TIMED => {
            let start = event.start_unix.ok_or(err::INVALID_TIME)?;
            let tzid = event.start_tzid.trim();
            if tzid.is_empty() || tzid.eq_ignore_ascii_case("UTC") {
                push_prop(out, &format!("DTSTART:{}", format_utc_stamp(start * 1000)));
                if let Some(end) = event.end_unix {
                    push_prop(out, &format!("DTEND:{}", format_utc_stamp(end * 1000)));
                }
            } else {
                let local_start = format_local_from_unix(start, tzid)?;
                push_prop(out, &format!("DTSTART;TZID={tzid}:{local_start}"));
                if let Some(end) = event.end_unix {
                    let local_end = format_local_from_unix(end, tzid)?;
                    push_prop(out, &format!("DTEND;TZID={tzid}:{local_end}"));
                }
            }
        }
        KIND_ALL_DAY => {
            let start = event.start_date.as_deref().ok_or(err::INVALID_TIME)?;
            push_prop(
                out,
                &format!("DTSTART;VALUE=DATE:{}", format_date_value(start)?),
            );
            if let Some(end) = event.end_date.as_deref() {
                push_prop(
                    out,
                    &format!("DTEND;VALUE=DATE:{}", format_date_value(end)?),
                );
            }
        }
        _ => return Err(err::INVALID_TIME.to_string()),
    }

    push_prop(out, "END:VEVENT");
    Ok(())
}

/// Build a VCALENDAR document for the given rows.
pub fn build_vcalendar(
    events: &[IcsExportEvent],
    include_locations: bool,
) -> Result<String, String> {
    ensure_location_policy(events, include_locations)?;
    let mut out = String::new();
    push_prop(&mut out, "BEGIN:VCALENDAR");
    push_prop(&mut out, "VERSION:2.0");
    push_prop(&mut out, &format!("PRODID:{PRODID}"));
    push_prop(&mut out, "CALSCALE:GREGORIAN");
    for event in events {
        append_vevent(&mut out, event, include_locations)?;
    }
    push_prop(&mut out, "END:VCALENDAR");
    Ok(out)
}

fn unique_ics_path(dir: &Path) -> Result<PathBuf, String> {
    let first = dir.join(format!("{ICS_BASENAME}.{ICS_EXT}"));
    if !first.exists() {
        return Ok(first);
    }
    for n in 2..=ICS_MAX_SUFFIX {
        let candidate = dir.join(format!("{ICS_BASENAME}-{n}.{ICS_EXT}"));
        if !candidate.exists() {
            return Ok(candidate);
        }
    }
    Err("Could not find an unused calendar filename".to_string())
}

fn open_ics_file(path: &Path) -> std::io::Result<std::fs::File> {
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    options.open(path)
}

/// Write ICS text under `dir`; returns the basename written.
pub fn write_ics_to_dir(dir: &Path, content: &str) -> Result<String, String> {
    std::fs::create_dir_all(dir).map_err(|e| format!("Failed to create Downloads folder: {e}"))?;
    for _ in 0..ICS_MAX_SUFFIX {
        let path = unique_ics_path(dir)?;
        match open_ics_file(&path).and_then(|mut f| {
            f.write_all(content.as_bytes())?;
            f.sync_all()?;
            Ok(())
        }) {
            Ok(()) => {
                return path
                    .file_name()
                    .map(|name| name.to_string_lossy().into_owned())
                    .ok_or_else(|| "Missing calendar filename".to_string());
            }
            Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(format!("Failed to write calendar file: {e}")),
        }
    }
    Err("Could not find an unused calendar filename".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::squad_event::{EventStatus, Place, KIND_ALL_DAY, KIND_TIMED};

    fn timed_event() -> IcsExportEvent {
        IcsExportEvent {
            id: "ev-1".into(),
            title: "Standup; sync".into(),
            summary: "Line1\nLine2".into(),
            location: "https://meet.example/x".into(),
            place: Place::Online,
            kind: KIND_TIMED,
            start_unix: Some(1_772_668_800), // 2026-03-05 09:00 America/New_York
            end_unix: Some(1_772_672_400),
            start_date: None,
            end_date: None,
            start_tzid: "America/New_York".into(),
            status: EventStatus::Active,
            updated_at_ms: 1_700_000_000_000,
        }
    }

    fn offline_event() -> IcsExportEvent {
        IcsExportEvent {
            id: "ev-2".into(),
            title: "Meetup".into(),
            summary: String::new(),
            location: "42 Secret Lane".into(),
            place: Place::Offline,
            kind: KIND_ALL_DAY,
            start_unix: None,
            end_unix: None,
            start_date: Some("2026-03-10".into()),
            end_date: Some("2026-03-11".into()),
            start_tzid: "America/New_York".into(),
            status: EventStatus::Cancelled,
            updated_at_ms: 1_700_000_000_000,
        }
    }

    #[test]
    fn escape_text_handles_specials() {
        assert_eq!(escape_text("a;b,c\\d\ne"), "a\\;b\\,c\\\\d\\ne");
    }

    #[test]
    fn offline_location_gate_requires_confirm() {
        let events = vec![offline_event()];
        assert!(needs_offline_location_confirm(&events));
        assert_eq!(
            ensure_location_policy(&events, false).unwrap_err(),
            err::ICS_OFFLINE_LOCATION_CONFIRM
        );
        assert!(ensure_location_policy(&events, true).is_ok());
        assert!(ensure_location_policy(&[timed_event()], false).is_ok());
    }

    #[test]
    fn build_vcalendar_emits_vevents_without_rrule() {
        let ics = build_vcalendar(&[timed_event(), offline_event()], true).unwrap();
        assert!(ics.contains("BEGIN:VCALENDAR"));
        assert!(ics.contains("BEGIN:VEVENT"));
        assert!(ics.contains("UID:ev-1@pacto.local"));
        assert!(ics.contains("SUMMARY:Standup\\; sync"));
        assert!(ics.contains("DESCRIPTION:Line1\\nLine2"));
        assert!(ics.contains("DTSTART;TZID=America/New_York:"));
        assert!(ics.contains("DTSTART;VALUE=DATE:20260310"));
        assert!(ics.contains("STATUS:CANCELLED"));
        assert!(ics.contains("LOCATION:42 Secret Lane"));
        assert!(!ics.contains("RRULE"));
        assert!(ics.matches("BEGIN:VEVENT").count() == 2);
    }

    #[test]
    fn build_vcalendar_omits_location_when_not_included() {
        let online = timed_event();
        let ics = build_vcalendar(&[online], false).unwrap();
        assert!(!ics.contains("LOCATION:"));
    }

    fn ics_temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "pacto-ics-{}-{}-{}",
            label,
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos(),
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn write_ics_to_dir_uses_unique_names() {
        let dir = ics_temp_dir("unique");
        let first = write_ics_to_dir(&dir, "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n").unwrap();
        assert_eq!(first, "pacto-calendar.ics");
        let second = write_ics_to_dir(&dir, "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n").unwrap();
        assert_eq!(second, "pacto-calendar-2.ics");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
