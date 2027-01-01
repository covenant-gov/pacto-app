---
name: Pacto Concepts
last_updated: 2026-12-31
---

# Pacto Concepts

A shared vocabulary for humans and coding agents working on Pacto. Terms are ordered from identity outward.

## Identity

| Term | Definition |
|------|------------|
| **npub** | Nostr public key. The user's human-readable identifier and the root of trust. |
| **nsec** | Nostr secret key. Stored encrypted; never exposed to the frontend or network. |
| **BIP-39 seed** | The same mnemonic seed that derives the Nostr keypair and the embedded EVM wallet. See `docs/wallet/HD_DERIVATION_V1.md`. |
| **squad key** | A phrase-derived EVM account whose purpose is `squad`. Used for treasury, governance, and roster-bound actions. |
| **advanced key** | A phrase-derived or imported EVM account whose purpose is `advanced`. Not exposed in Settings UI; squad paths refuse these addresses. |

## Messaging

| Term | Definition |
|------|------------|
| **DM** | Direct message. End-to-end encrypted NIP-17/NIP-59 Gift Wrap (kind 1059) addressed to a peer's npub. |
| **Rumor** | The inner, decrypted Nostr event after a Gift Wrap is opened. Kinds include 14 (text), 15 (file), 7 (reaction), 30078 (typing), and structured application rumors. |
| **MLS** | Messaging Layer Security. The open protocol used for private group messaging; implemented via the `mdk` engine. |
| **Squad** | A private community hub — a group of people sharing MLS channels and optionally a treasury. Stable id = announcements MLS group id. |
| **Network** | An inter-organizational hub — a "Squad of Squads" — for cross-group coordination. |
| **Squad-pair** | Partner coordination link between two anchor squads. Uses the same announcements-group-id rule as squads. See `docs/communities/DESIGN.md`. |
| **Channel** | A chat stream inside a Squad or Network. Each channel is backed by an MLS group id. |
| **Announcements** | The first channel of every squad/network. Its MLS group id is the parent's stable identifier. |
| **Commons** | Public discovery feed for squads and time-bounded broadcasts; top-level navigation. |
| **Gift Wrap** | NIP-59 outer envelope (kind 1059). Hides sender, recipient, and metadata from relays. |
| **MlsWelcome / kind 443** | MLS group invitation payload delivered inside a Gift Wrap. |
| **MlsGroupMessage / kind 444** | MLS-encrypted group traffic on the wire; `h` tag = wire group id. |

## Notifications

| Term | Definition |
|------|------------|
| **Catch up** | Cross-squad surface listing items the member missed. Indexes items whose canonical home is elsewhere; never a second store of record. |
| **Notification level** | Per-chat setting with three values: `All messages`, `Mentions only` (default), `Nothing`. Replaces a binary mute toggle. |
| **Interrupt / Record / Passive** | Severity tiers. Interrupt fires an OS banner and sound; Record is silent but counted and reviewable; Passive renders inline and never counts. |

## Governance and finance

| Term | Definition |
|------|------------|
| **pacto-gov** | Upstream governance contract library for modular voting and decision rules. See `docs/wallet/PACTO_GOV.md`. |
| **pacto-squad-sponsor** | Upstream factory for deploying squad infrastructure (treasury, governance, hats). See `docs/wallet/PACTO_SQUAD_SPONSOR.md`. |
| **Squad infra** | On-chain artifacts deployed for a squad: Safe treasury, governance module, and Hats tree. Persisted in SQLite (`squad_infra`). |
| **Safe** | Gnosis Safe multi-signature contract used as the squad treasury. |
| **Hats Protocol** | On-chain role management. Hats define roles that can be granted, revoked, and checked by contracts. |
| **Roster EVM** | Per-squad binding of `(parent_id, member_npub) → EVM address`. Required for governance signing and ACL. See `docs/communities/DESIGN.md` and `docs/governance/ACCESS_CONTROL.md`. |
| **Squad ACL** | App-layer preflight: roster address → Hats / Squad Admin → capabilities before Rust signs. UI gates are advisory. See `docs/governance/ACCESS_CONTROL.md`. |
| **Gov capability** | Named action the ACL authorizes (e.g. `proposeTreasury`, `startMutiny`, `mutateTrackedTokens`). |
| **Proposal** | A pacto-gov governance action (spend, role change, etc.) voted on by squad members. |
| **Upgradable roles** | General role-management copy, with no power level in view. Roles can be granted, changed, or taken away. Spanish: **Roles actualizables**. |
| **Revocable officer roles** | Mid-level positions of power. A leader or the group can take the role back if the holder does not serve well. Adjective is **revocable**, never **recallable**. Spanish: **Roles revocables**. |
| **Elected stewards** | Top-level positions of power (captain, steward). Holders are chosen by vote. Spanish: **Representantes electos**. |
| **WalletBar** | The in-thread wallet UI for sending tokens, requesting payments, and announcing transactions. |

## Architecture

| Term | Definition |
|------|------------|
| **pacto-release.json** | Per-release manifest generated from GitHub release assets, consumed by the public landing/download page. Includes platform, friendly label, asset URL, and file size. |
| **Tauri v2** | Desktop app framework: Svelte frontend in a webview, Rust backend. |
| **invoke** | Frontend -> backend typed RPC via `tauri-apps/api/core`. |
| **emit** | Backend -> frontend event pushed through `AppHandle::emit`. |
| **per-account SQLite** | Two databases per npub: `pacto.db` (messages, chats, squad metadata) and `vector-mls.db` (MLS crypto state only). Resetting the latter costs group access, not history. |
| **read-plane** | Frontend viem read-only chain access: balances, contract observation, receipt polling. |
| **Rust send** | WalletBar and governance writes are signed and broadcast from the Rust backend using Alloy. |
| **require_capability** | Rust ACL gate on squad-scoped writes; denies unbound roster or missing hat/role before broadcast. |
| **Greenfield** | Repo posture: no public alpha shipped yet; prefer breaking, minimal paths over compatibility shims. |

## Onboarding

| Term | Definition |
|------|------------|
| **Verified seed-backup gate** | A first-run safety ritual where the user writes down their BIP-39 seed offline and verifies a random subset of words before accessing risky actions. See `docs/brainstorms/2026-07-18-onboarding-verified-seed-backup-requirements.md`. |
| **Progressive gate** | Enforcement model where the main app shell is available but specific risky actions are blocked until the user completes a required step (e.g., backup verification). |
| **Backup verified** | Per-account status indicating the user has successfully completed the verified seed-backup ritual. |
| **Random-subset verification** | Backup verification method that asks the user to enter a random subset of words by their position numbers (e.g., words #3, #7, #12). |

## Dev environment

| Term | Definition |
|------|------------|
| **dev-world** | One-command dev boot: an authenticated, populated, locally-routed sandbox built by bots. Requires Docker; refuses the real OS data directory. |
| **world-state manifest** | Versioned cast description (persona, npub, key reference, ETH address, bot id, squad role); the single identity contract across pacto-app, pacto-dev-env, and pacto-bot-api. |
| **invite-first** | Dev seeding rule: bots create squads and invite identities in; MLS store copies/transfers are never used (split-brain hazard). |
| **persona cast** | Small owned set of pre-rehearsed pacto-bot-api bot roles (e.g. captain, skeptical candidate) selectable at dev-world boot. |
| **sandbox handle** | Machine-readable record a booted sandbox writes into its own root: resolved port set, sandbox root, relay and chain endpoints, manifest path, identity npub. Agents read it instead of assuming defaults. |
| **sandbox-only identity** | A dev identity stamped at derivation as unusable outside a sandbox. The app refuses to authenticate one while any non-local relay is in the resolved relay set, so a repo-derivable key cannot become a real account. |

## See also

- `docs/svelte5-reference.md` — Svelte 5 runes and frontend patterns used in Pacto components
- `docs/README.md` — authoritative docs index
- `STRATEGY.md` — why these concepts matter and what the product is trying to achieve
- `docs/ARCHITECTURE.md` — how the concepts connect in code
