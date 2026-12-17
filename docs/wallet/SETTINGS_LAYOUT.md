# Profile vs Settings

Profile, Wallet, and Settings open from the top-bar avatar menu. **Profile** (`activeView === 'profile'`) is identity. **Wallet** (`activeView === 'wallet'`) hosts the squad wallet. **Settings** (`activeView === 'settings'`) is infra: relays, chains, RPC, and danger. **Security & Backup** is `accountDestination === 'security'` on that view: its own page, not a block in the settings scroll. The breadcrumb is Settings, then Security & Backup.

The DM **WalletBar** stays peer-context send. It is not this page.

## Profile (no section sidebar)

`AccountProfileView` is one column, max width about 720px. Implementation: `src/components/profile/AccountProfileView.svelte`. The space switcher returns to the hub. A back control exists only on the username subview.

| Block | Contents |
|--------|----------|
| Setup checklist | Backup, Pimlico API key, claim username. Hidden only after all three are done |
| Identity | Kind 0 edit (avatar and bio; name is read-only once a username is minted), one heading, `@handle` when a username is minted. A check on that heading means this npub has a minted username. The block stays visible during kind 0 load, with a corner spinner while that load is in flight. Edit stays disabled until the username chain read is ready or has failed. The Pacto ID row stays mounted while editing |
| Pacto ID | Label “Your Pacto ID” plus `InfoTip`. `CopyableKeyPill` copies the raw npub. Share copies `nostr:<npub>`. Show QR opens `Modal` with a real QR of that URI. No seed or key export on this row |
| Username card | Known Pacto contracts only (catalog from `pacto-protocol-addresses.json`). v1: one full-width username card when claimed (name, token, bound EVM, pending line). Click opens the username view for claim or address rotation. Empty slot is the claim call to action |
| Wallet summary | Primary squad account (name + copyable `0x`) and fiat total. **Manage** opens the wallet destination. No balance list, Send, Receive, or gas on this card |
| Security | One row opens Security & Backup |

## Wallet

`activeView === 'wallet'` mounts `src/components/wallet/AccountWalletView.svelte`. Breadcrumb is Account › Wallet. Profile keeps a summary card; **Manage** opens this view.

| Block | Contents |
|--------|----------|
| Accounts | Squad accounts from one recovery phrase. Each row: name, Primary badge, copyable address, squad chips, fiat beside settlement ETH. Rename is icon-only. **Set as primary** calls `setActiveEvmAccount`. Add account stays. No seed or key export |
| Networks | Live rows for enabled settlement chains. Test networks (Sepolia, and Anvil only in debug builds) are collapsed, labeled as test funds, and show no fiat. **Add tokens** stays on this card |
| Total | Settlement fiat and ETH across accounts. Test networks are excluded |
| Sponsored gas | Short eligibility line, then the existing `EvmDashGasSection` disclosure |

Header **Send** and **Receive** use the primary account. Send still validates and signs in one confirm step; it shows the signing account and a test-funds banner on non-settlement networks. Receive shows that same address, a network control, a test-funds warning on Sepolia, and a QR.

The DM money panel is peer send, request, and one-tap address share. Choosing an account in its details disclosure calls `setActiveEvmAccount` (the same primary account). The token list and import stay in that disclosure.

Enabled chains and RPC stay in Settings.

## Settings (sidebar)

`AccountSettingsView` uses `SettingsPage` plus a sticky section list.

| Anchor | Section | Contents |
|--------|---------|----------|
| `#settings-nostr` | Nostr | Relay list, add/remove custom relays |
| `#settings-evm` | EVM | Preferred network, enabled chains, RPC, Pimlico sponsored-gas key |
| `#settings-app` | App | Theme selector, Privacy (Who can message me, Blocked, Reported) |
| `#settings-notifications` | Notifications | App notification prefs |
| `#settings-commons` | Commons | Hidden Commons tags |
| `#settings-experimental` | Experimental | Imported key opt-in. On: import a private key. Existing imported keys stay listed either way. Not the squad or DM signer. Rename stays here. Export does not |
| `#settings-dangerzone` | Dangerzone | Logout |

Sections default to expanded. Unknown persisted collapse keys are ignored.

The sidebar **Security & Backup** item calls `openSecurityBackupSection()`. That destination mounts `SecurityBackupPage`: backup status, recovery phrase, one key (Nostr or any EVM account, including imported), and everything. Export buttons exist only on that page. A page Back control and the Settings crumb both return to this sidebar (the crumb is hidden on narrow widths).

## EVM highlights (Settings)

- **Preferred network** — default filter network; lives with enabled chains in `EvmWalletExtras`.
- **Enabled chains** — grouped L1 / L2 / testnet; at least one chain must stay on.
- **RPC endpoints** — personal RPC URLs, default endpoint picker, provider signup links.
- **Sponsored gas (Pimlico)** — account bundler API key in `SettingsSponsoredGas`.

Squad keys are managed on the wallet view.

## Wallet summary address

`get_wallet_summary` optional `address` must be a **squad-purpose** key on this account (fail closed). The DM wallet and prefetch pass the primary account address. Omit it only when the caller wants the active signer without naming it.

## Building blocks (Settings / Profile)

Normative cookbook for account chrome. Interaction taste also lives in [docs/design-system/UI.md](../design-system/UI.md). CI ratchet: `pnpm check:settings-profile-ui` (scoped to `src/components/settings/**` and `src/components/profile/**`).

### Where UI belongs

| Put it on… | When |
|------------|------|
| **Profile** | Identity, Pacto ID, username NFT, wallet summary link, Security & Backup link |
| **Wallet** | Squad wallet viewing, squad EVM account management, sponsored-gas disclosure. `activeView === 'wallet'` |
| **Settings** | Relays, preferred/enabled chains, personal RPC, Pimlico sponsored-gas key, app prefs, notifications, experimental imported-key opt-in, logout. The sidebar link to Security & Backup opens that destination |
| **Neither** | DM WalletBar send/request (peer chat), squad governance / dashboard — follow-up work outside this doc |

Some Profile blocks still live under `src/components/settings/` (`ProfileSection`, `EvmDashGasSection`). Prefer importing those shared pieces over inventing a parallel tree; do not re-home them without an explicit migration.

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

Account / network **pickers** (e.g. Profile wallet account switcher) are dedicated controls. Do **not** reuse `MoreActionsMenu` for selection pickers; that component is for secondary actions (edit name).

### Adding a Settings section

1. Add a stable `settings-*` id to `SETTINGS_SECTION_IDS` in `src/lib/settings/settings-section-collapse.ts`.
2. Mount a `SettingsCollapsibleSection` from `AccountSettingsView`.
3. Add a sidebar entry in `SettingsPage`.
4. Use the primitives above; run `pnpm check:settings-profile-ui` before finish.
