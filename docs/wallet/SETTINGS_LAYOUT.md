# Profile vs Settings

Profile and Settings both open from the top-bar avatar menu. **Profile** (`activeView === 'profile'` and destination `profile`) is identity. **Wallet** (same view, destination `wallet`) hosts the squad wallet. **Settings** (`activeView === 'settings'`) is infra: relays, chains, RPC, Security & Backup, and danger.

The DM **WalletBar** stays peer-context send. It is not this page.

## Profile (no section sidebar)

`AccountProfileView` is one column, max width about 720px. Implementation: `src/components/profile/AccountProfileView.svelte`. The space switcher returns to the hub. A back control exists only on the username subview.

| Block | Contents |
|--------|----------|
| Identity | Kind 0 edit (avatar and bio; name is read-only once a username is minted), one heading, `@handle` when a username is minted. A check on that heading means this npub has a minted username. The block stays visible during kind 0 load, with a corner spinner while that load is in flight. Edit stays disabled until the username chain read is ready or has failed. The Pacto ID row stays mounted while editing |
| Pacto ID | Label “Your Pacto ID” plus `InfoTip`. `CopyableKeyPill` copies the raw npub. Share copies `nostr:<npub>`. Show QR opens `Modal` with a real QR of that URI. Overflow export still links to Security & Backup |
| Username card | Known Pacto contracts only (catalog from `pacto-protocol-addresses.json`). v1: one full-width username card when claimed (name, token, bound EVM, pending line). Click opens the username view for claim or address rotation. Empty slot is the claim call to action |
| Wallet summary | Primary squad account (name + copyable `0x`) and fiat total. **Manage** opens the wallet destination. No balance list, Send, Receive, or gas on this card |
| Security | One row opens Security & Backup |

## Wallet destination

`accountDestination === 'wallet'` still uses `activeView === 'profile'` and mounts `AccountWalletView`. Breadcrumb is Account › Wallet. This view is the former profile wallet column, unchanged: hero, squad EVM, and gas. Send and Receive stay on the hero.

| Block | Contents |
|--------|----------|
| Wallet hero | Primary squad account (name + chevron when more than one account, copyable `0x`). Choosing an account sets the primary account: DM signer and receive address. Total, then the shared balance list (quiet network menu when more than one chain is enabled; add, scan, and remove tokens from that list). Send (any `0x`) and Receive (share address; no QR) sit under the rows. Token send only — not Username NFT address rotation |
| Squad EVM | Squad account rows (add/edit/label; export **links to Settings**). The primary account is chosen from the wallet hero or the DM wallet, not a separate signer/receiver form |
| Sponsored gas | Disclosure (`EvmDashGasSection`) — personal `global_sponsored_fee_usage` plus Sepolia global pool spendable |

The wallet picker and the DM wallet picker both call `setActiveEvmAccount`. That account is the signer and the receive address. `WalletHomeSendModal` loads balances for that address and sends with `fromAccountId`; it does not change the primary account again on confirm. Wallet balance fetches pass `getWalletSummary(..., address)` and stay in memory; they do not write the WalletBar summary cache. The DM wallet cache is keyed by the primary address.

Enabled chains and RPC stay in Settings. Tokens are added and removed from the balance list on the wallet view and in the DM wallet.

## Settings (sidebar)

`AccountSettingsView` uses `SettingsPage` plus a sticky section list.

| Anchor | Section | Contents |
|--------|---------|----------|
| `#settings-nostr` | Nostr | Relay list, add/remove custom relays |
| `#settings-evm` | EVM | Preferred network, enabled chains, RPC |
| `#settings-app` | App | Theme selector |
| `#settings-notifications` | Notifications | App notification prefs |
| `#settings-commons` | Commons | Hidden Commons tags |
| `#settings-experimental` | Experimental | Imported key opt-in. On: import a private key. Existing imported keys stay listed either way. Not the squad or DM signer |
| `#settings-security-backup` | Security & Backup | Backup status plus seed / one key / all export |
| `#settings-dangerzone` | Dangerzone | Logout |

Sections default to expanded. Unknown persisted collapse keys are ignored.

## EVM highlights (Settings)

- **Preferred network** — default filter network; lives with enabled chains in `EvmWalletExtras`.
- **Enabled chains** — grouped L1 / L2 / testnet; at least one chain must stay on.
- **RPC endpoints** — personal RPC URLs, default endpoint picker, provider signup links.

Squad keys are managed on the wallet view.

## Wallet summary address

`get_wallet_summary` optional `address` must be a **squad-purpose** key on this account (fail closed). The DM wallet and prefetch pass the primary account address. Omit it only when the caller wants the active signer without naming it.

## Building blocks (Settings / Profile)

Normative cookbook for account chrome. Interaction taste also lives in [docs/design-system/UI.md](../design-system/UI.md). CI ratchet: `pnpm check:settings-profile-ui` (scoped to `src/components/settings/**` and `src/components/profile/**`).

### Where UI belongs

| Put it on… | When |
|------------|------|
| **Profile** | Identity, Pacto ID, username NFT, wallet summary link, Security & Backup link |
| **Wallet destination** | Squad wallet viewing, squad EVM account management, sponsored-gas disclosure. Same `activeView` as Profile, `accountDestination === 'wallet'` |
| **Settings** | Relays, preferred/enabled chains, personal RPC, app prefs, notifications, Security & Backup export, experimental imported-key opt-in, logout |
| **Neither** | DM WalletBar send/request (peer chat), squad governance / dashboard — follow-up work outside this doc |

Some Profile blocks still live under `src/components/settings/` (`ProfileSection`, `EvmAccountsSection`, `EvmDashGasSection`). Prefer importing those shared pieces over inventing a parallel tree; do not re-home them without an explicit migration.

### Required primitives

| Need | Use |
|------|-----|
| Settings section shell | `SettingsPage` + `SettingsCollapsibleSection` |
| Add / edit form modal | `SettingsFormModal` + fields from `src/styles/form-controls.css` (`.ui-field`, `.ui-select`, `.ui-input`, `.ui-textarea`) |
| Section `h3` | `SettingsSubheading` |
| Labeled row + trailing actions | `SettingsActionRow` |
| Overflow / secondary row actions | `MoreActionsMenu` (⋮), even for a single item |
| Tips / disclaimers / trademark | `InfoTip` — never an always-visible hint paragraph under a toggle or heading |
| Refresh / Edit | `RefreshIconButton` / `EditIconButton` (icon-only) |
| Public key (npub or `0x`) | `CopyableKeyPill` — label or account name above; key and copy control inside one pill. Shows the full key when the pill’s container is at least 28rem wide; otherwise `shortPublicKey`. Copy writes the full value. Hover `title` is the full key. |
| Copy icon (inside that pill) | `CopyIconButton` — do not place a second copy control beside a raw key |
| Crypto amounts | `formatAssetAmount` (`src/lib/evm/format-token-amount.ts`) — 6 display decimals |
| Short key text | `shortPublicKey` (`src/lib/governance/hats-tree-annotations.ts`); `shortEvmAddress` is the same cut for `0x` |

### Modal rule

- Settings **add/edit** forms → `SettingsFormModal`.
- **Destructive confirm** (e.g. logout) and **sensitive-export PIN** flows may use `Modal` or `SensitiveExportModal`.
- Pacto ID QR → `Modal`.

### Pickers vs overflow

Account / network **pickers** (e.g. Profile wallet account switcher) are dedicated controls. Do **not** reuse `MoreActionsMenu` for selection pickers; that component is for secondary actions (export in Settings, edit name).

### Adding a Settings section

1. Add a stable `settings-*` id to `SETTINGS_SECTION_IDS` in `src/lib/settings/settings-section-collapse.ts`.
2. Mount a `SettingsCollapsibleSection` from `AccountSettingsView`.
3. Add a sidebar entry in `SettingsPage`.
4. Use the primitives above; run `pnpm check:settings-profile-ui` before finish.
