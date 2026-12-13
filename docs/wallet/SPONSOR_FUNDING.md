# Sponsor funding (ops)

What must hold ETH for **sponsored UserOps** on Sepolia. **Source of truth:** [`pacto-protocol-addresses.json`](../../src/lib/evm/pacto-protocol-addresses.json) — see [PROTOCOL_ADDRESS_BOOK.md](./PROTOCOL_ADDRESS_BOOK.md). After a factory / full-system cutover, seed the **new** paymaster float, recreate squad clones, and **refresh the pins below** to match the JSON.

## Mental model

| Bucket | Cadence | Job |
|--------|---------|-----|
| **Pools** | Re-up as sponsorship is spent | Product budget. Successful UserOps pull from the pool in `postOp` and refill the paymaster float. |
| **Paymaster deposit** | Seed **once** per paymaster (again after cutover, or if float drops below next UserOp `maxCost`) | ERC-4337 prepaid float so the bundler can accept the op *before* `postOp` runs. |
| **Squad factory stake** | Once per chain / paymaster | Bundler reputation — **not** gas. |
| **EntryPoint** | **Do not fund** | Shared ledger. It *holds* each paymaster’s deposit; it is not a funding target. |

Day-to-day: **top up pools**. Treat `paymaster.deposit()` as bootstrap / recovery of the float, not the primary spend account. Funding a pool does **not** fix `PAYMASTER_DEPOSIT_LOW`; funding a paymaster does **not** refill a drained pool (`SPONSOR_POOL_LOW`).

Flow: EntryPoint locks paymaster float → work runs → pool refills float → EntryPoint pays the bundler.

## Sepolia pins (copy / Etherscan)

**Only** sponsorship funding contracts (pools, paymasters, squad factory for stake). Not a general address book — no NFT, Hats, Safe, gov masters, registries, or EntryPoint here. This file is the sole allowed hex paste outside the JSON (`.cursor/rules/protocol-address-pins.mdc`). Explorer: [sepolia.etherscan.io](https://sepolia.etherscan.io).

### Re-up these — pools

| Role | Address | Write | Read |
|------|---------|-------|------|
| Bootstrap mint pool | [`0x619D5a645e416c7aCf96a04F5c490AACAA887153`](https://sepolia.etherscan.io/address/0x619D5a645e416c7aCf96a04F5c490AACAA887153) | `deposit()` | `spendablePoolWei()` |
| Global sponsor pool | [`0x69d5Bae544913fA7840cDD2B7F99073f688c9460`](https://sepolia.etherscan.io/address/0x69d5Bae544913fA7840cDD2B7F99073f688c9460) | `deposit()` | `spendablePoolWei()` |

**Per-parent squad pool** is the sponsor **clone** pool for that squad — not in the address book. Use Treasury in-app, or the clone address from `squad_infra` / Deploy Governance after create. Fund with `sponsor.pool().deposit()` (or Treasury).

### Seed once — paymaster float + stake

| Role | Address | Write | Read |
|------|---------|-------|------|
| Global paymaster | [`0x30904d91BeD6EeB720499A48d8840B483369637d`](https://sepolia.etherscan.io/address/0x30904d91BeD6EeB720499A48d8840B483369637d) | `deposit()` | `getDeposit()` |
| Squad paymaster | [`0x734Cd82B6732f2067De52A3B9F6a5f86843ee424`](https://sepolia.etherscan.io/address/0x734Cd82B6732f2067De52A3B9F6a5f86843ee424) | `deposit()` | `getDeposit()` (or EP `balanceOf` below) |
| Squad sponsor factory | [`0xEd1dAd3d42159CA504e86151beAfBce6c86f86ae`](https://sepolia.etherscan.io/address/0xEd1dAd3d42159CA504e86151beAfBce6c86f86ae) | `addPaymasterStake(uint32)` (≥0.1 ETH, delay ≥1 day on Sepolia) | stake via factory / EP views |

`paymaster.deposit()` credits that paymaster’s balance **on** EntryPoint. Prefer calling `deposit()` on the paymaster. Upstream global helper: `pnpm fund:paymaster:sepolia` in pacto-username-nft.

## Global stack (`globalUsernameSponsor`)

Username claim/rotation and global topHat factory/gov sponsorship.

| # | Contract | Cadence | Role |
|---|----------|---------|------|
| 1 | `bootstrapMintPool` | Re-up | First username `claim()` (`bootstrap` path) |
| 2 | `globalSponsorPool` | Re-up | Post-mint member writes; global topHat factory/gov |
| 3 | `pactoGlobalPaymaster` | Seed once | Prepaid float for every global UserOp |

- First bootstrap claim only needs **#1 + #3**. Empty global pool does not block first claim.
- Full global sponsorship (rotate + 0-ETH factory/gov) needs **all three** seeded; then re-up **#1 / #2** as they drain.
- EIP-7702 **activation** gas is ops EOA — not drawn from either pool.

## Squad stack (`squadSponsor`)

Per-parent squad-sponsored gov writes (crew bootstrap, hats, etc.).

| # | Bucket | Cadence | Scope |
|---|--------|---------|-------|
| 1 | Squad sponsor **pool** | Re-up | Per parent (clone) |
| 2 | Shared paymaster **deposit** | Seed once | Once per chain / paymaster |
| 3 | Shared paymaster **stake** | Once | Reputation via factory — not gas |

Do **not** put paymaster-float ETH in the squad pool. Symptom map: [OPERATOR_SMOKE.md](./OPERATOR_SMOKE.md) (`PAYMASTER_DEPOSIT_LOW` vs `SPONSOR_POOL_LOW`).

## Totals for “everything sponsored works”

| Stack | Seed once | Re-up ongoing |
|-------|-----------|---------------|
| Global | Global paymaster deposit (± stake if required) | Bootstrap pool, global pool |
| Squad | Squad paymaster deposit + factory stake | Each parent’s sponsor pool |
| Combined | **2** paymaster floats (+ squad stake) | **3** pool types (bootstrap, global, per-squad) |

Squad paymaster is irrelevant to username claim. Global paymaster is irrelevant to squad-pool UserOps.

## Quick checks

```bash
BOOK=src/lib/evm/pacto-protocol-addresses.json
SEPOLIA_RPC="${SEPOLIA_RPC:?}"

# Pools (re-up when low)
BOOTSTRAP=$(jq -r '.networks.sepolia.globalUsernameSponsor.bootstrapMintPool' "$BOOK")
GLOBAL=$(jq -r '.networks.sepolia.globalUsernameSponsor.globalSponsorPool' "$BOOK")
cast call "$BOOTSTRAP" 'spendablePoolWei()(uint256)' --rpc-url "$SEPOLIA_RPC"
cast call "$GLOBAL" 'spendablePoolWei()(uint256)' --rpc-url "$SEPOLIA_RPC"

# Paymaster float (seed once; recover if below next maxCost)
GPM=$(jq -r '.networks.sepolia.globalUsernameSponsor.pactoGlobalPaymaster' "$BOOK")
SPM=$(jq -r '.networks.sepolia.squadSponsor.paymaster' "$BOOK")
cast call "$GPM" 'getDeposit()(uint256)' --rpc-url "$SEPOLIA_RPC"
# Squad PM: same idea via EntryPoint.balanceOf (read-only — not a fund step)
SEP=$(jq -r '.networks.sepolia.squadSponsor.entryPoint' "$BOOK")
cast call "$SEP" 'balanceOf(address)(uint256)' "$SPM" --rpc-url "$SEPOLIA_RPC"
```

Typical smoke: pools **~1 ETH** each (re-up); each paymaster float **≥0.1 ETH** once (deposit ≥ UserOp `maxCost`); squad stake **≥0.1 ETH** once.

### EntryPoint (read only — not a funding target)

Shared EntryPoint v0.7 for global and squad: [`0x0000000071727De22E5E9d8BAf0edAc6f37da032`](https://sepolia.etherscan.io/address/0x0000000071727De22E5E9d8BAf0edAc6f37da032).

Use Read Contract → `balanceOf(paymaster)` to inspect prepaid float. Do **not** treat this address as something to “fill.” To add float, call `deposit()` on the paymaster (or, equivalently, `depositTo(paymaster)` on EntryPoint with value — same credit, still funding the **paymaster**, not EntryPoint).

## Related

- [PACTO_SQUAD_SPONSOR.md](./PACTO_SQUAD_SPONSOR.md) — squad PM deposit/stake cast commands
- [USERNAME_NFT.md](./USERNAME_NFT.md) — global vs squad path order
- [SPONSORED_USEROP_7702.md](./SPONSORED_USEROP_7702.md) — transport + bootstrap fund matrix
- [OPERATOR_SMOKE.md](./OPERATOR_SMOKE.md) — runnable Sepolia checklist (§1 squad, §10 username)
