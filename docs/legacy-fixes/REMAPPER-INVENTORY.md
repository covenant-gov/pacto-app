# One-shot remapper inventory

Research note for the prune catalog. **No remappers were deleted in this pass.** Follow-up PRs do the deletes.

Classification:

| Class | Meaning |
|-------|---------|
| **One-shot remapper** | Runs on load / persist / launch to rewrite old slugs, keys, or filenames. Safe to delete when no remaining install needs it. |
| **Ongoing product path** | Still part of the current contract. Keep. |
| **Unclear** | Needs a human call before a prune PR. |

## Prune criteria

Delete a remapper only when **all** of the following hold:

1. **Class is one-shot.** Current wire formats, protocol dual-publish, Svelte 5 syntax interop, and in-session temp-id remaps are not one-shot.
2. **The writer is gone.** Current `main` no longer persists the old slug, key, filename, or schema that the remapper consumes.
3. **Cohort condition** — at least one of:
   - Every remaining alpha/dev install has launched a build that already rewrote (or reset) the old shape at least once.
   - A persistence / storage-format version bump no longer reads the old key, and unknown values **reset to default** (greenfield). Prefer this over eternal mapping tables.
   - The catalog row is marked removed after an explicit operator check that no install is still on builds from before the introducing change.
4. **Tests that exist only to assert obsolete → current go with the remapper.** Keep tests that assert unknown → default.
5. **Do not replace a mapping table with a new dual-read.** If a leftover value might still appear, reset to the current default and document that one-line behavior.

Logout-only `localStorage.removeItem` lists are **cleanup**, not remappers. Drop a prefix from that list when the key is no longer written **and** the matching remapper is gone.

## First prune slice

**Recommended follow-up (one PR):** persist remaps for superseded hub slugs and leftover settings mode aliases.

| Delete | Keep in that PR |
|--------|-----------------|
| `remapObsoleteHubChannelId` / `OBSOLETE_DASHBOARD_IDS` | `OBSOLETE_DEFAULT_HUB_NAMES` strip in `hub-channel-rows.ts` |
| `normalizeHubChannelName` obsolete branches, `isObsoleteToolsShelfName`, `toolsModeFromObsoleteHubName`, `migrateLastHubChannelNamesBySquad` | `OBSOLETE_HUB_SIDEBAR_NAMES` filter in `parent-navbar.ts` |
| `parseSettingsChannelMode` leftover `personal` → `you` and `us` → `about` | Unknown settings modes already reset to `you`; keep that |
| Tests that only assert those remaps | Tests that unknown governance / tools / settings modes reset to default |

**Why this slice first.** Mapping tables hide the real path (`tools`, `__governance__`, `__squad_settings__`). Sidebar/catalog **strip sets** still hide leftover catalog rows on every hydrate; deleting the strips in the same PR would let `board` / `polls` / `personal-alerts` rows reappear until the catalog is rewritten. `normalizeSquadFromStorage` strips in memory and does not by itself write the cleaned catalog back.

**Risk.** After persist remaps go, a last-opened hub of `docs` / `board` / `__my_dashboard__` resets to the current default instead of restoring `#tools` / `#settings`. Acceptable under greenfield. Deep links that still pass an obsolete name would miss unless the caller already uses current slugs.

**Suggested prune condition.** No remaining alpha cohort on builds from before PR 516 (hub rename) **and** the later `#board` → `#tools` layout. Catalog: [LF-004](./LF-004-hub-obsolete-name-remaps.md).

**Immediate follow-up (not this slice):** delete the two `OBSOLETE_*` name sets plus `historyBackfillRequest` skip entries that exist only for obsolete sidebar names (`board`, `personal-alerts`, `join-requests`, leftover shelf names as **channel** names). Do that after one release that still strips, or after confirming squad catalogs on disk are current.

## Inventory

### One-shot remappers (prune candidates)

| ID | Path | What it remaps | Trigger | Suggested prune condition |
|----|------|----------------|---------|---------------------------|
| LF-001 | `db::repair_evm_address_if_needed`; `get_evm_address`; `get_wallet_summary` | Stored `settings.evm_address` hashed with a `0x04` prefix → canonical keccak | Wallet summary / EVM address read | Every remaining DB has opened wallet/address once on a repair build. Note: [LF-001](./LF-001-evm-address-repair.md) |
| LF-002 | `legacyModeToRows`, `isLegacyAutomaticSet` in `watched-tokens.ts` | `pacto_wallet_bar_token_filter` / `_visibility` (and the old automatic USDC+USDT watched set) → `pacto_wallet_watched_erc20_v1_*` | `loadWatchedErc20Rows` | New key present or default empty/catalog rows; no remaining bar-filter keys. Note: [LF-002](./LF-002-wallet-bar-token-filter-migration.md) |
| LF-003 | `drainTargets` ghost loop in `open-channel-join.ts` | Pre-fix sidebar rows inserted before MLS Welcome accept | Open-channel drain on load / welcome | No remaining ghost rows; drain wanted pending joins only. Note: [LF-003](./LF-003-open-channel-ghost-heal.md) |
| LF-004 | `hub-channel-names.ts`, `hub-channel-rows.ts`, `parent-navbar.ts`, `squad-hub-nav.ts`, `persistence.ts` | `board` / `polls` / `events` / `docs` → `tools`; `__my_dashboard__` → settings; `__squad_dashboard__` / `__squad_wargame__` → governance chrome; obsolete sidebar names stripped | Account load; sidebar build; hub resolve | See [First prune slice](#first-prune-slice). Note: [LF-004](./LF-004-hub-obsolete-name-remaps.md) |
| LF-005 | `parseSettingsChannelMode` in `navigation.ts` | Leftover `personal` → `you`, `us` → `about` | `loadAccountState` | Same PR as LF-004 persist remaps. Unknown modes (`squad`, `access`) already reset to `you`. |
| LF-006 | `account_manager::migrate_legacy_databases` | `vector.db` → `pacto.db`; `vector-mls.db` → `pacto-mls.db` (plus WAL/SHM and `mls.archive.*`) | App launch, before other DB access | No remaining `vector.db` / `vector-mls.db` on disk. Docs: `docs/storage-layout/SQLITE_AND_FILES.md` |
| LF-007 | `mls_store_reset.rs` detect / harvest / archive | Pre-MDK-0.8.0 store (schema ≥100) → archive + harvest admins/welcomes | MLS engine open | No remaining V100–V104 stores. **Keep** `mls_store_reset_state` restore UI until lost groups are restored or public v1 documents rejoin. Docs: `docs/mls/ARCHITECTURE.md` |
| LF-008 | `migrateEnabledChainsV1` in `wallet-ui-prefs.ts` | Enabled-chains blob `v: 1` (Anvil-in-defaults) → `v: 2` | `loadWalletEnabledChains` | All blobs already `v: 2`; unknown version already resets to Sepolia+Arbitrum |
| LF-009 | `loadBallots` in `parent-polls.ts` | `pacto_parent_poll_ballots_v1_*` dual-read when v2 key is absent | Poll ballot hint load | After one save, v2 is written; v1 is never deleted. Prune when v1 keys are unused; optionally `removeItem` v1 in the same PR |
| LF-010 | `migration::migrate_key_derivation` / `derive_legacy_key` | PIN key-derivation v1 (no per-device salt) → v2 Argon2id+salt; re-encrypts rows | Unlock | `key_derivation_version` is 2 on every remaining account. New accounts already start at v2. Docs: `docs/security/CRYPTOGRAPHY.md` |
| LF-011 | `db::repair_legacy_hex_reaction_npubs` | Reaction `events.npub` 64-char hex → bech32 | Every DB connection open | Scan matches nothing (idempotent). Cheap, but still one-shot |
| LF-012 | `migrations::reconcile_legacy_checksums_for_table` (+ MLS twin) | Pre-0.6.0 refinery checksums hashed with `i32` schema versions → current `i64` checksums | `run_migrations` / MLS store ready | No remaining history rows with the legacy i32 checksum. After rewrite the function is a no-op |
| LF-013 | `STARTUP_CHECK_PREFIX_V1` in `startup-check.ts` | v1 courtesy-check keys ignored (v2 defaults on); v1 prefix only cleared on logout | Logout cleanup, not load | Drop v1 from logout cleanup when no v1 keys remain. Load path already ignores v1 (reset-to-default) |

### Ongoing product path (keep)

| Path | Why it is not a one-shot remapper |
|------|-----------------------------------|
| `remapActiveSquadNavigation` | In-session temp id (`creating-squad-*`) → saved squad id during create |
| Klipy `…_pending` → npub-scoped disclosure key | Current product: disclosure can be accepted before persistence npub exists |
| `parseSquadGovernanceChannelMode` / `parseSquadToolsChannelMode` unknown → default | Already greenfield. No mapping table. Former slugs `stickers` / `roles` as **governance** modes reset to `status` |
| `squad-network.ts` dropping `v: 1` blobs | Already reset-to-unset; no mapping table |
| MLS KeyPackage kinds **30443 and 443** (`mls_key_package_kinds`) | Live NIP-EE dual-publish / dual-fetch, including other clients |
| `mls_store_reset_state` lost-group / pending-wrapper restore | Product surface for accounts that already reset |
| Svelte 5 “legacy mode” harnesses / god-component shells | Component syntax migration, not persisted-state remaps |
| `isSupersededLoaderKey` | Stale async response guard, not a layout remap |
| Virtual buckets `inbox` / `polls` / `join_requests` | Current MLS routing (`docs/mls/VIRTUAL_CHANNEL_ROUTING_ADR.md`). `monitor` → `inbox` was a breaking rename with **no** dual-read |
| `infraTypeFromLegacyProvider` / `squadInfraLegacyProvider` | MLS announce + dashboard DTO aliases for **current** infra types (`gnosis_safe` ↔ `standalone_safe`, …). Not an install-upgrade remap; delete only with an announce schema bump |
| Refinery `baseline_existing_account` | Schema bootstrap for DBs that predate `refinery_schema_history`; keep until those DBs are gone, then it is a one-shot (not inventoried as a slug remapper) |
| `historyBackfillRequest` skip of **current** hub names (`tools`, `governance`, `settings`, `gov-practice`, `events`, `docs` as tools modes) | Those names are still not chat history |

### Unclear (human call)

| Path | Question |
|------|----------|
| `withLegacyProvider` / `primaryGovernanceView` `provider` field | Dashboard compat until every surface reads `infraType`. Refactor vs prune: product call, not an alpha-cohort age-out |
| LF-007 restore UI vs detect/harvest | Harvest/archive can die when no pre-0.8.0 store remains; restore UI may need to stay for already-reset accounts. Split the prune |

## Gaps

**Catalog vs code (this pass fills the catalog):** LF-001–LF-003 were catalogued. Missing from the catalog before this inventory: hub persist/strip remaps (LF-004), settings leftover aliases (LF-005), `vector.db` rename (LF-006), MLS pre-0.8.0 reset (LF-007), wallet enabled-chains v1 (LF-008), poll ballot v1 dual-read (LF-009), PIN key-derivation v1 (LF-010), hex reaction npub repair (LF-011), refinery i32 checksum reconcile (LF-012), startup-check v1 ignore (LF-013).

**Docs vs code:**

- `docs/shell/LAYOUT.md` says superseded `pacto_squad_dashboard_mode_*` is ignored. Grep finds **no reader**. Already pruned from the load path. Logout cleanup still lists `pacto_parent_dashboard_mode` (different prefix) — leftover key cleanup only.
- LF-002’s note did not mention `isLegacyAutomaticSet` (watched-token rows that match the old automatic USDC+USDT set are rewritten to empty). That is the same one-shot family; the note now mentions it.
- `historyBackfillRequest` skip list mixes current hub names with obsolete sidebar names. Obsolete names belong with LF-004’s follow-up strip, not a separate catalog row.

**Not gaps:** Svelte 5 legacy-mode tests; MLS 443 KeyPackages; Klipy pending disclosure key.

## Related tests (delete with the remapper)

| Remapper | Tests that exist mainly for obsolete → current |
|----------|------------------------------------------------|
| LF-004 persist | `hub-channel-names.test.ts` (`remapObsoleteHubChannelId`, `normalizeHubChannelName` shelves, `toolsModeFromObsoleteHubName`, `migrateLastHubChannelNamesBySquad`); `squad-hub-nav.test.ts` my-dashboard remap |
| LF-004 strip (later) | `hub-channel-rows.test.ts` / `parent-navbar.test.ts` obsolete-row strip cases |
| LF-005 | `navigation.test.ts` `personal` / `us` parse cases (keep unknown → `you`) |
| LF-002 | `watched-tokens.test.ts` legacy mode / automatic-set cases |
| LF-008 | `wallet-ui-prefs.test.ts` `migrateEnabledChainsV1` |
| LF-009 | `parent-polls.test.ts` v1 ballot key |
| LF-006 | `account_manager` `migrate_legacy_database*` tests |
| LF-007 | `mls_store_reset` classify/harvest tests; keep restore-state tests |
| LF-010 | `migration.rs` v1→v2 tests |
| LF-011 | `legacy_reaction_npub_repair_tests` |
| LF-012 | `legacy_i32_checksum` / `reconcile_legacy_checksums_for_table` tests |
