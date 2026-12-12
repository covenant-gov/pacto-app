# LF-004 — Hub obsolete-name persist remaps

## Symptom (alpha / dev only)

Older builds remembered last-opened hub rows under superseded slugs (`board`, separate `polls` / `events` / `docs` shelves, `__my_dashboard__`, `__squad_dashboard__`, `__squad_wargame__`). After the governance / tools / settings hub rename, those values had to land on `#tools`, `#settings`, or `#governance` (Live | Wargame) instead of a missing sidebar row.

## Root cause

Sidebar catalog and last-opened maps persisted the old names and virtual ids. Current layout is `#announcements` → `#governance` → `#tools` → `#settings`.

## What we shipped

- **Permanent (keep after v1):** current hub slugs and virtual ids; unknown persisted hub names / settings modes reset to default.
- **Legacy only (candidate to remove):** mapping tables and persist migrators that rewrite obsolete slugs to current ones. Catalog/sidebar **strip sets** are a second, later prune (they hide leftover catalog rows on hydrate).

## Code locations

- `src/lib/squad/hub-channel-names.ts` — `remapObsoleteHubChannelId`, `normalizeHubChannelName`, `toolsModeFromObsoleteHubName`, `migrateLastHubChannelNamesBySquad`
- `src/stores/persistence.ts` — calls `migrateLastHubChannelNamesBySquad` on load
- `src/lib/squad-hub-nav.ts` / `src/lib/navigation/open-squad-governance.ts` — remap on resolve
- `src/stores/navigation.ts` — leftover `personal` / `us` in `parseSettingsChannelMode` (LF-005; same first prune PR)
- `src/lib/squad/hub-channel-rows.ts` / `src/lib/parent-navbar.ts` — `OBSOLETE_*` strip sets (keep until a follow-up)

## User-facing / relay impact

**Local only.** No Nostr fields. After prune, a leftover last-opened slug resets to the current default hub instead of being rewritten.

## Removal checklist (before public v1)

- [ ] Confirm no supported install still needs persist remaps (builds from before PR 516 and the later `#board` → `#tools` rename).
- [ ] Delete persist remappers listed above; keep unknown → default parsers.
- [ ] Delete tests that only assert obsolete → current; keep unknown → default tests.
- [ ] Leave `OBSOLETE_*` strip sets until catalogs on disk are current (or one more release that still strips).
- [ ] Update **CATALOG.md** and [REMAPPER-INVENTORY.md](./REMAPPER-INVENTORY.md).
- [ ] QA: fresh install + one account with injected obsolete last-opened keys (expect default hub, not a crash).
