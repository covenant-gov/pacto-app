---
title: Cross-squad My calendar, series edit-following, and .ics export
type: feat
date: 2026-12-14
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
status: implementation-ready
issue: 473
---

# Cross-squad My calendar, series edit-following, and .ics export

## Goal Capsule

- **Objective:** A member who belongs to several squads sees one personal calendar of upcoming meetings, can change a weekly series from one occurrence onward without hand-editing each row, and can save a private `.ics` file on their device.
- **Means:** Read the existing per-squad SQLite event replica as a Catch-up-style index; extend series authoring so “this and following” updates remaining occurrences; build RFC 5545 text locally and write it via a save dialog or Downloads — no hosted feed URL.
- **Authority:** GitHub issue #473 proposal and risks (user-directed). Builds on merged squad events MVP (PR #488 / `docs/plans/2026-11-04-0209-feat-squad-events-reminders-plan.md`). Weekly create (cap 8, shared `series_id`, zone math) already shipped; this plan does not re-open that.
- **Stop:** No hosted calendar URL. No new wire traffic for the index. No second store of record. Do not put offline addresses into `.ics` without an explicit warn-and-confirm. Do not expand beyond week/month views, the listed filters, series “this and following”, and local `.ics` export.
- **Execution:** Code.
- **Finishes:** Top-level My calendar; edit-this-and-following for series authors/admins; one-event and feed `.ics` export with the offline-address warning.

## Product Contract

### Summary

Once squads post encrypted events, a member still opens each squad to see what is coming. My calendar is a top-level view that combines the local replica from every squad (and network parent) the member belongs to. It filters by squad, channel, and RSVP status, and shows week and month layouts. It reads SQLite only. Recurring meetings remain NIP-52-compatible individual rows linked by `series_id`; editing “this and following” rewrites the remaining active occurrences. Export writes a local `.ics` file only.

### Problem Frame

PR #488 gave `#tools` → Events, RSVP, local reminders, and create-time weekly series (eight rows, shared `series_id`). It left cross-squad indexing, “edit this and following”, and `.ics` out of scope. NIP-52 has no recurrence rule; duplicated metadata plus a shared series id is the compatible path. A hosted feed URL would leak membership.

### Key Decisions

- **My calendar is an index, like Catch up.** (issue #473 / CONCEPTS.md — chosen over a sync’d second calendar store). Governs R1–R4.
- **Week and month layouts only.** (issue #473). Agenda/list remains the per-squad shelf. Governs R3.
- **Filters: squad, channel, RSVP status.** (issue #473). Governs R2.
- **Weekly create stays as shipped (cap 8, `series_id`, zone expansion).** (PR #488; issue risk “cap ahead of time”). Governs R5.
- **“This and following” updates remaining active occurrences in place (same event ids), applying field changes and a start-time delta; cancelled rows stay cancelled.** (issue #473 “replaces the remaining ones” + keep RSVPs and reader simplicity). Governs R6–R7.
- **`.ics` is local-file only; warn before including offline addresses.** (issue #473 risks). Governs R8–R10.
- **Timed starts stay unix + `start_tzid`; series math stays in the event zone.** (issue #473 risks; already in `squad_event_time`). Governs R5, R6.

### Requirements

**My calendar**

- R1. A top-level **My calendar** view lists events from every parent the member’s local replica holds. It does not subscribe or fetch; it reads SQLite only. Opening an occurrence navigates into that squad’s event detail (existing deep link).
- R2. The view filters by squad (parent), channel, and the viewer’s RSVP (`accepted` / `tentative` / `declined` / none).
- R3. Layout modes: **week** and **month**. Viewer-local civil days for placement; when `start_tzid` differs from the viewer, keep the existing shelf convention of showing the event zone beside the time.
- R4. Cancelled events are visible when the filter allows them, labeled cancelled; muted / reminder prefs stay device-local and unchanged.

**Series**

- R5. Creating a weekly series remains the existing path: up to eight individual events, shared `series_id`, DST rules unchanged.
- R6. When editing an occurrence that has a `series_id`, the author or squad admin chooses **This event only** (existing single update) or **This and following**. Following means this occurrence and every later active occurrence in the same series (by start), same parent.
- R7. “This and following” applies the edited title, summary, place, location, channel, duration, and zone to each remaining active row, and shifts each start by the same civil/unix delta as the anchor occurrence’s old→new start. It does not resurrect cancelled rows. It does not create new ids. Cap and membership/admin checks match existing update authorization.

**`.ics` export**

- R8. From My calendar (feed for the current filter/range) and from event detail (one event), the member can export to a local `.ics` file. No URL, no upload, no relay publish of the calendar.
- R9. Before writing a file that would include any offline (`place=offline`) location string, show a warning that the file contains offline addresses and require confirm. Online links may be included without that special warn (still local-only).
- R10. ICS uses UTC or TZID per timed events; all-day uses VALUE=DATE. Cancelled → STATUS:CANCELLED. Do not invent RRULE; export expanded instances as separate VEVENT rows (NIP-52-compatible).

### Actors

- A1. Member — opens My calendar, filters, exports, RSVPs via existing detail.
- A2. Author / squad admin — edits one occurrence or this-and-following.

### Key Flows

- F1. Open My calendar → see week/month of events from all squads → click → squad event detail.
- F2. Edit series occurrence → choose this and following → remaining active rows update; peers converge via existing update rumors.
- F3. Export feed or one event → optional address warning → local `.ics` saved.

### Acceptance Examples

- AE1. Two squads’ upcoming events appear on My calendar without new relay traffic; filtering to one squad hides the other.
- AE2. Editing occurrence 3 of 8 “this and following” changes 3–8 (active only); 1–2 unchanged; a cancelled 5 stays cancelled.
- AE3. Exporting a feed that includes an offline address requires confirm; declining leaves no file. A feed of online-only events writes without that warn.
- AE4. Exported `.ics` opens as separate VEVENTs for a weekly series (no RRULE), with cancelled STATUS when applicable.

### Scope Boundaries

**In**

- Cross-squad My calendar (week/month + filters).
- Series “this and following” update.
- Local `.ics` for one event or current feed.

**Out**

- Hosted calendar URL / CalDAV / push of membership.
- New recurrence rules beyond existing weekly create + edit-following.
- Reminder / Catch up redesign (already shipped).
- Public Commons calendar.
- Issues #474 / #475.

### How This Work Fits Together

Depends on squad events replica + series_id from PR #488. Complements per-squad `#tools` Events shelf (canonical create/RSVP home). Catch up remains the missed-reminder index; My calendar is the forward-looking index.

### Resolve Before Planning

None — issue proposal and risks settle product behavior; #488 supplies the replica and create-time series.

### Deferred to Planning

- Exact nav chrome placement (sidebar vs top-bar) — match existing Catch up / spaces patterns.
- Save dialog vs Downloads-only for `.ics` — prefer user-chosen path via dialog when available; Downloads fallback acceptable.
- Whether month cells show title truncation vs count chips — implementer chooses densest readable pattern under design-system tokens.

## Planning Contract

Settled from issue #473 + PR #488 grounding. Nav: top-bar control next to Catch up, `activeView: 'calendar'`. ICS: build in Rust, write under Downloads (same pattern as recovery phrase). Month cells: title truncated; overflow as `+N`.

## Implementation Units

### U1 — Cross-squad calendar list (Rust + API)

- Add `list_my_calendar_events` Tauri command: all `squad_events` rows for the unlocked account (same DTO shape as `list_squad_events`, including RSVPs / `can_edit`).
- Register in `lib.rs`; wrap in `src/lib/api/squad-events.ts`.
- Unit tests: multi-parent rows return; empty replica returns `[]`.

### U2 — Edit this and following (Rust + form)

- Add `send_squad_event_update_following`: load series mates after the anchor by start; for each active row, apply metadata from the form and shift start/end by the anchor old→new delta (timed unix or all-day civil days); preserve `series_id`; skip cancelled; same auth as update.
- Extend form submission with `updateFollowing` scope; CreateEventModal radios when `editing.seriesId` set.
- Tests: three active + one cancelled; only following active rows change.

### U3 — Local `.ics` export (Rust + UI)

- Pure ICS builder for one or many DTOs (VEVENT per row, no RRULE; STATUS:CANCELLED; LOCATION when confirmed).
- `export_squad_events_ics { eventIds, includeLocations }` → Downloads filename; refuse offline locations unless `includeLocations`.
- Detail + My calendar export controls + confirm modal for offline addresses.
- Tests: ICS shape; warn gate.

### U4 — My calendar UI

- `ViewType` + `openMyCalendar`; top-bar button; `MyCalendarView` week/month + filters; deep-link via existing `focusSquadEvent`.
- en/es i18n; thin AuthenticatedApp branch only.
- Frontend unit tests for filter/layout helpers.

## Verification Contract

- `pnpm check`, `pnpm lint`, `pnpm check:tauri-commands`, `pnpm check:i18n-toasts`, `pnpm check:settings-profile-ui`
- `pnpm test` (new calendar/ICS/form tests)
- `cargo test --lib` focused on `squad_event` / new ICS module
- Manual/sandbox: week view across two parents, edit-following, ICS file in Downloads

## Definition of Done

- Requirements R1–R10 satisfied on the branch
- PR opens against `main` with `Closes #473`, test summary, UI screenshots
- Reviewer `daopunk` requested or `@daopunk` mentioned in a PR comment
