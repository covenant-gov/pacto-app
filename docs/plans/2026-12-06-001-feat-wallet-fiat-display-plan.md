---
title: Show fiat (USD) next to token amounts across wallet views
type: feat
date: 2026-12-06
topic: wallet-fiat-display
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
execution: code
origin: https://github.com/covenant-gov/pacto-app/issues/584
todos:
  - id: fiat-helpers
    content: Shared fiat formatter, display-state helper, locale-aware formatApproxUsd
    status: pending
  - id: testnet-totals
    content: Exclude sepolia/local from totals and skip their Chainlink fetches for display
    status: pending
  - id: balance-rows
    content: Per-asset fiat on WalletBalanceList plus Profile/DM totals
    status: pending
  - id: send-fiat
    content: Shared send-amount fiat line; snapshot on confirm; no new confirmation step
    status: pending
  - id: i18n-docs-tests
    content: en/es strings, USD_PRICING.md + wallet README, unit tests
    status: pending
---

# Show fiat (USD) next to token amounts — Plan

## Goal Capsule

- **Objective:** Every wallet balance row and send amount shows an approximate USD figure next to the token amount, without implying testnet funds are money.
- **Means:** Reuse the existing Chainlink `usdValue` / `wallet_get_usd_spot_prices` path. Add one shared formatter and one small display component. Do not add a third-party price API.
- **Authority:** [Issue 584](https://github.com/covenant-gov/pacto-app/issues/584). Data layer is already on `main`; this plan is the UI + testnet-honesty contract.
- **Stop:** No CoinGecko (or other HTTP price API). No EUR/COP. No amount-in-USD input. No Receive fiat. No new send confirmation screen. No gas-estimate work unless a follow-up issue asks for it.
- **Execution:** Code. One PR.

## Product Contract

### Summary

Balances today render `ETH 0.000000`. The summary already carries per-asset `usdValue`, `totalUsdApprox`, and `usdPricingStatus`, but only the total line uses it — and that total currently mixes Sepolia oracle numbers into a real-looking `$`. Send modals already fetch spot prices for a muted USD line; it is hardcoded `en-US`, duplicated, and still runs on testnets.

Users should see **token amount primary, fiat secondary**, always marked approximate (`≈`). Testnet and Anvil rows never show a dollar figure.

### Problem Frame

- `WalletBalanceList` prints symbol + `formatAssetAmount` only.
- `ProfileWalletHero` and `WalletBar` print `${total.toFixed(2)}` with no locale and no per-row fiat.
- `formatApproxUsd` is `en-US` only and drops trailing zeros (`$0.5`).
- Backend `get_wallet_summary` adds Sepolia/local ETH/USDC/USDT into `totalUsdApprox`. Sepolia Chainlink is a test-feed number, not spendable USD.
- Frontend `PRICED_SYMBOLS` includes `WETH`; Rust never sets `usdValue` for WETH, so a watched WETH row forces `partial`.
- Send has no network-fee line today. Fee fiat cannot ship without inventing a gas quote UI.

### Key Decisions

- **KD1 — Chainlink only.** No CoinGecko, no proxied HTTP catalog. Custom ERC-20s without a feed show `—` plus `InfoTip`. Privacy matches `docs/wallet/USD_PRICING.md`.
- **KD2 — USD only; formatter is locale-aware.** Currency stays `USD`. `Intl.NumberFormat` uses `$locale` from svelte-i18n (`en` / `es`). Other currencies are a later issue.
- **KD3 — Testnet and local never show `$`.** `sepolia` and `local` are display-only networks. Rows show i18n **Testnet · no value** (local uses the same copy, or a local-specific string if it reads better). Do not fetch Chainlink for those networks for wallet display. Do not add their `usdValue` into totals. Filter-to-Sepolia shows the testnet label, not a dollar total.
- **KD4 — WETH is ETH/USD 1:1.** Backend attaches `usdValue` for `WETH` with `eth_usd`. Aligns the TS priced-asset set with what the oracle actually covers (`ETH`, `WETH`, `USDC`, `USDT`).
- **KD5 — Zero priced balance is `$0.00`, not a dash.** Unpriced (no feed) is `—`. Failed oracle is `—` + tip. Different states.
- **KD6 — No fee fiat in this PR.** Send does not estimate gas today. Amount fiat ships; fee fiat is a follow-up. Confirm this if product wants fee in 584’s acceptance list anyway.
- **KD7 — No extra confirmation step.** The send form is the confirmation view. Snapshot the ≈ USD at Confirm. Success toast may include that snapshot. Receive stays fiat-free.
- **KD8 — Amounts never wait on a second price fetch.** One `get_wallet_summary` round-trip is enough. Rows render `formatAssetAmount` as soon as the summary (or cache) is present, even when `usdValue` is null. Do not call `getWalletUsdSpotPrices` from balance lists.

### Requirements

**Display**

- R1. Profile wallet (`ProfileWalletHero` → `WalletBalanceList`) and DM wallet (`WalletBar` → same list) show per-asset fiat next to the token amount. Same component, no fork.
- R2. Wallet total is always approximate: `≈ $14.20` (locale-formatted). Partial: `≈ $X` plus existing partial copy. Unavailable: existing unavailable copy, no invented number.
- R3. Send (profile `WalletHomeSendModal` and DM `WalletTransferStubModal`) shows ≈ fiat for the typed amount via one shared helper. Confirm uses the last good snapshot. Request mode may keep the same amount line (already shared).
- R4. Receive shows no fiat.

**Networks and assets**

- R5. `mainnet` and `arbitrum` may show `$`. `sepolia` and `local` must not.
- R6. Assets without a feed (DAI, WBTC, LINK, user-added ERC-20s) show `—` + `InfoTip` (`wallet.fiatUnavailable`).
- R7. Never fabricate a rate. Null stays null.

**Loading / stale / failure**

- R8. While the summary is in flight and no cached row exists, keep current “loading balances”. Once a row exists, token amount is visible; fiat may be a short skeleton until `usdValue` is present on a settlement network.
- R9. If refresh fails and a previous priced snapshot remains, keep those figures and show muted **as of hh:mm** (locale time) when `fetchedAt` is older than 90s. Do not blank fiat.
- R10. Unavailable / null fiat: em dash + `InfoTip`. Refresh rides the existing balance refresh control. No retry loop.
- R11. Fiat is an estimate: visible `≈` on values and totals.

### Out of scope

- Amount-in-USD input toggle (issue already marks this a follow-up).
- Network fee / gas fiat (no fee quote UI; file a follow-up if 584’s fee bullet must ship).
- Non-USD currencies.
- Third-party price APIs.
- Redesign of DM wallet IA (#558) beyond using the same fiat primitive.
- Changing Receive, QR, or announcement card chrome.

### Actors / surfaces

| Surface | Change |
|---------|--------|
| `WalletBalanceList` | Secondary fiat on each asset row |
| `ProfileWalletHero` total | Shared approx formatter; testnet-aware |
| `WalletBar` total | Same as Profile |
| `WalletHomeSendModal` | Shared amount-fiat helper; skip on testnet |
| `WalletTransferStubModal` | Same helper (send + request amount line) |
| `WalletReceiveModal` | None |

## Current code (do not rediscover)

| Piece | Where |
|-------|--------|
| Chainlink + 90s cache | `src-tauri/src/evm/wallet_prices.rs`, `docs/wallet/USD_PRICING.md` |
| Per-asset `usdValue` | `get_wallet_summary` in `wallet_ops.rs`; TS `WalletSummaryAsset` |
| Totals / status | `wallet-summary-usd.ts`, `summaryPricing` in `wallet-summary-view.ts` |
| Spot prices for Send | `getWalletUsdSpotPrices`, `amountToApproxUsd`, `formatApproxUsd` in `src/lib/wallet/pricing.ts` |
| Last-good summary | `wallet-summary-cache.ts` (`fetchedAtMs`); WalletBar hydrates, Profile does not persist |
| Shared amount list | `src/components/wallet/WalletBalanceList.svelte` (Profile + DM) |
| Token amounts | `formatAssetAmount` — unchanged |
| Tips | `InfoTip` — not a hint paragraph |

Backend today fetches feeds **before** network snapshots, and counts Sepolia feeds in `usd_pricing_status_from_feeds`. Totals include testnet `usd_value`.

## Design

### Shared display state

Add pure helpers (name as you like; keep them next to pricing):

```ts
type FiatKind = 'loading' | 'value' | 'stale' | 'zero' | 'unavailable' | 'unpriced' | 'testnet';

function isFiatSettlementNetwork(network: string): boolean {
  return network === 'mainnet' || network === 'arbitrum';
}
```

| Kind | When | Render |
|------|------|--------|
| `testnet` | network is `sepolia` or `local` | i18n testnet copy, no `$` |
| `loading` | settlement network, prices not yet on the row, summary still loading prices | fiat-only skeleton (`Skeleton`), token amount already shown |
| `zero` | `usdValue === 0` on a priced settlement asset | `≈ $0.00` |
| `value` | finite `usdValue > 0`, age ≤ 90s | `≈ $14.20` |
| `stale` | last good `usdValue`, age > 90s, refresh failed or skipped | `≈ $14.20` + muted as-of |
| `unpriced` | DAI / custom token (not in feed set) | `—` + InfoTip |
| `unavailable` | priced settlement asset, `usdValue == null`, not loading | `—` + InfoTip |

90s matches `CACHE_TTL` in `wallet_prices.rs`. Export `WALLET_USD_PRICE_TTL_MS = 90_000` in TS and mention the pair in `USD_PRICING.md`. Do not duplicate the number in Rust.

### Formatter

Replace the `en-US` + `minimumFractionDigits: 0` behavior:

- Always 2 fraction digits for wallet fiat (`$0.00`, `$0.50`, `$99.99`).
- Totals use the same helper; drop raw `toFixed(2)` and the hardcoded `$` in Svelte.
- Prefix `≈` in the helper or a thin `formatApproxFiatUsd` wrapper so Send and totals cannot drift.
- Locale from `get(locale)` / `$locale`, fallback `en`.

Keep `formatApproxUsd` as the public name if call sites are few; change tests that expect `$0.5` and `$100` without cents. Prefer always-cents for money on this surface (totals already used two cents).

### Component

New runes child, e.g. `src/components/wallet/AssetFiat.svelte`:

- Props: `kind`, `usdValue`, `asOfMs?`, `locale`
- Renders skeleton / `≈ …` / `—` + `InfoTip` / testnet copy
- `tabular-nums`, `--text-muted` for secondary fiat
- Used only from `WalletBalanceList` (and optionally the send USD line)

Do **not** convert `WalletBar.svelte` or the send modal shells to runes. Carve the fiat bit into this child.

Row layout (keep symbol left, amounts right):

```
ETH                    0.004200
                       ≈ $14.20
```

Narrow WalletBar: stack fiat under the token amount, right-aligned. Do not squeeze `$` onto the same line if it wraps badly.

### Totals

`summaryPricing` / `sumPricedUsd` / `pricingStatusForNetworks` must ignore `sepolia` and `local`.

When the visible filter is only testnet/local: do not show `≈ $X`. Show the testnet copy (or unavailable if there are no rows).

When mixed: total is settlement networks only. Do not treat excluded testnet assets as “some assets not priced”.

Backend (preferred, greenfield):

- Skip Chainlink jobs for `sepolia` / `local`.
- Leave `usd_value: None` on those rows.
- `total_usd_approx` and `usd_pricing_status` count settlement feeds only.
- Update `usd_pricing_status_tests` that currently treat Sepolia as a required feed.

Frontend still defends the same rule so a stale cached summary cannot paint Sepolia as cash.

### Send

Extract the duplicated `usdLine` in `WalletHomeSendModal` and `WalletTransferStubModal` into `amountFiatLine(...)` (pure TS + i18n keys).

- Settlement + known asset + valid amount + prices ok → `≈ $X`
- Testnet/local → testnet copy; **do not** invoke `getWalletUsdSpotPrices`
- Unknown asset → unpriced copy + optional InfoTip
- Loading prices → existing `wallet.loadingUsdRates` (or a skeleton)
- Oracle fail → existing unavailable copy; keep last good `pricesResult` if the modal already had one this session

At Confirm, store `{ usdApprox, fetchedAtMs }` in component state for the toast. If prices were unavailable, toast stays hash-only.

### Stale snapshot

WalletBar already keeps last-good summary on failed refresh via `getMatchingCachedSummary`. Profile keeps in-memory summary on failed refresh when the address is unchanged, but has no `fetchedAt`.

- Track `summaryFetchedAtMs` next to `summary` in both parents (WalletBar: use cache `fetchedAtMs` when showing cache; Profile: `Date.now()` on success).
- Pass into the list / total so `AssetFiat` can show as-of.
- Do not bump `WALLET_SUMMARY_CACHE_VERSION` unless the persisted shape must change; `fetchedAtMs` is already on disk.

### WETH

In `wallet_ops.rs` asset loop, map `WETH` like ETH (`eth_usd * decimal`). Keep DAI/WBTC/LINK/custom at `None`.

### i18n (en + es)

Add keys under `wallet.*` (names flexible):

- `wallet.fiatUnavailable` — InfoTip: Fiat value unavailable right now.
- `wallet.fiatTestnetNoValue` — Testnet · no value
- `wallet.fiatAsOf` — as of {time}
- Tighten total copy so the number itself carries `≈` rather than a separate `$` in markup.

Do not put `docs/wallet/USD_PRICING.md` in user-facing error strings (existing `usdPricesUnavailable` already does; leave it unless you touch that key).

Copy uses `—` and `≈` and `…` as marks, not the words.

## Implementation order

1. **Helpers + tests** — settlement-network predicate, fiat kind, locale formatter, `sumPricedUsd` / `summaryPricing` ignore testnet. No UI yet.
2. **Backend** — skip testnet/local feeds; WETH→ETH/USD; adjust Rust unit tests.
3. **`AssetFiat` + `WalletBalanceList`** — wire Profile and WalletBar totals through the formatter.
4. **Send helper** — replace both `usdLine` blocks; skip spot fetch on testnet.
5. **Docs** — `USD_PRICING.md` (UI states, testnet, WETH, 90s as-of). Wallet README: one sentence that per-asset fiat is on the shared list.

## Tests

Pure TS (Vitest), no new Svelte render suite required beyond existing send-modal tests:

- `formatApproxUsd` / locale: `$0.00`, two cents, non-finite → `—`
- Fiat kind matrix: testnet, zero, value, stale (>90s), unpriced, unavailable
- `sumPricedUsd` / `pricingStatusForNetworks` / `summaryPricing`: Sepolia numbers do not enter totals; mainnet-only filter still prices; mixed wallet total is mainnet+arbitrum
- `amountToApproxUsd`: still null for unknown assets; WETH uses ETH rate if you extend it
- Send modal tests: mock `getWalletUsdSpotPrices` not called when `chainId === 'sepolia'`
- Rust: `usd_pricing_status_from_feeds` without sepolia keys; WETH usd mapping if you unit-test that loop

## Docs

Update:

- `docs/wallet/USD_PRICING.md` — display rules (≈, testnet, unpriced, stale as-of, zero vs dash), WETH, skip Sepolia feeds for display, UI entry points
- `docs/wallet/README.md` — index blurb that per-asset fiat is rendered from summary `usdValue`

## Verification

- `pnpm check`, `pnpm lint`, `pnpm check:tauri-commands`, `pnpm check:i18n-toasts`, `pnpm check:settings-profile-ui`
- `pnpm test` for touched wallet tests; `cd src-tauri && cargo test usd_pricing` (and any WETH/summary test)
- UI: Profile + DM WalletBar on mainnet (or cached summary) and on Sepolia-only. Send amount line on both. Receive unchanged.

MCP / `make dev-sandbox` if the desktop bridge is up: screenshot balance rows with fiat, Sepolia row without `$`, send modal amount line.

## Follow-ups (not this PR)

- Network fee fiat (needs a gas quote on the send form).
- Amount-in-USD input mode.
- Non-USD currencies.
- Optional HTTP catalog for arbitrary ERC-20s (opt-in / proxied only).
