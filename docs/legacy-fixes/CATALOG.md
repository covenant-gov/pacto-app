# Legacy fixes — removal catalog

Review before **public v1**. Remove from code when alpha/dev cohort no longer needs the path.

Inventory, prune criteria, and the first prune-slice recommendation: **[REMAPPER-INVENTORY.md](./REMAPPER-INVENTORY.md)**.

| ID | Summary | Code / entry points | Note |
|----|---------|---------------------|------|
| LF-013 | Startup-check v1 keys ignored (v2 defaults on); v1 prefix only cleared on logout | `STARTUP_CHECK_PREFIX_V1` in `startup-check.ts`; logout cleanup | [REMAPPER-INVENTORY.md](./REMAPPER-INVENTORY.md) |
| LF-012 | Pre-0.6.0 refinery checksums hashed with `i32` schema versions; rewrite to current checksums | `reconcile_legacy_checksums_for_table`; MLS store twin | [REMAPPER-INVENTORY.md](./REMAPPER-INVENTORY.md) |
| LF-011 | Reaction `events.npub` stored as 64-char hex instead of bech32 | `db::repair_legacy_hex_reaction_npubs` on every DB open | [REMAPPER-INVENTORY.md](./REMAPPER-INVENTORY.md) |
| LF-010 | PIN key-derivation v1 (no per-device salt) → v2 Argon2id+salt; re-encrypt rows | `migration::migrate_key_derivation`; `derive_legacy_key` | [REMAPPER-INVENTORY.md](./REMAPPER-INVENTORY.md) |
| LF-009 | Poll ballot hint dual-read of `pacto_parent_poll_ballots_v1_*` when v2 is absent | `loadBallots` in `parent-polls.ts` | [REMAPPER-INVENTORY.md](./REMAPPER-INVENTORY.md) |
| LF-008 | Wallet enabled-chains blob `v: 1` (Anvil-in-defaults) → `v: 2` | `migrateEnabledChainsV1` in `wallet-ui-prefs.ts` | [REMAPPER-INVENTORY.md](./REMAPPER-INVENTORY.md) |
| LF-007 | Pre-MDK-0.8.0 MLS store detect, harvest, archive | `mls_store_reset.rs`; restore UI is ongoing until groups return | [REMAPPER-INVENTORY.md](./REMAPPER-INVENTORY.md) |
| LF-006 | `vector.db` / `vector-mls.db` filename rename to `pacto.db` / `pacto-mls.db` | `account_manager::migrate_legacy_databases` at launch | [REMAPPER-INVENTORY.md](./REMAPPER-INVENTORY.md) |
| LF-005 | Leftover settings modes `personal` → `you`, `us` → `about` | `parseSettingsChannelMode` | [REMAPPER-INVENTORY.md](./REMAPPER-INVENTORY.md) |
| LF-004 | Hub obsolete-name persist remaps (`board` / shelves → `tools`; old dashboard ids) | `hub-channel-names.ts`; load in `persistence.ts` | [LF-004-hub-obsolete-name-remaps.md](./LF-004-hub-obsolete-name-remaps.md) |
| LF-003 | Ghost sidebar rows for open custom channels inserted before the channel MLS Welcome was accepted; drain heals them from a pending Welcome | `drainTargets` ghost loop in `open-channel-join.ts` | [LF-003-open-channel-ghost-heal.md](./LF-003-open-channel-ghost-heal.md) |
| LF-002 | WalletBar **Tokens** dropdown prefs in localStorage (`pacto_wallet_bar_token_filter` / older JSON visibility); migrate to `pacto_wallet_watched_erc20_v1_*` | `legacyModeToRows`; `loadWatchedErc20Rows` in `watched-tokens.ts` | [LF-002-wallet-bar-token-filter-migration.md](./LF-002-wallet-bar-token-filter-migration.md) |
| LF-001 | Wrong EVM `evm_address` stored (hashed `0x04` prefix); auto-repair from decrypted EVM key | `db::repair_evm_address_if_needed`; `db::get_evm_address`; `get_wallet_summary` | [LF-001-evm-address-repair.md](./LF-001-evm-address-repair.md) |

_Add new rows above this line._
