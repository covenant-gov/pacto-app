# Sponsor funding (ops)

What must hold ETH for **sponsored UserOps** on Sepolia. **Source of truth:** [`pacto-protocol-addresses.json`](../../src/lib/evm/pacto-protocol-addresses.json) — see [PROTOCOL_ADDRESS_BOOK.md](./PROTOCOL_ADDRESS_BOOK.md). After a factory / full-system cutover, re-fund the **new** paymaster, recreate squad clones, and **refresh the pins below** to match the JSON.

Pools ≠ paymaster EntryPoint deposit. Funding the wrong bucket does not fix `PAYMASTER_DEPOSIT_LOW`.

## Sepolia pins (copy / Etherscan)

**Only** sponsorship funding contracts (pools, paymasters, squad factory for stake, shared EntryPoint). Not a general address book — no NFT, Hats, Safe, gov masters, or registries here. This file is the sole allowed hex paste outside the JSON (`.cursor/rules/protocol-address-pins.mdc`). Explorer: [sepolia.etherscan.io](https://sepolia.etherscan.io).

### Global — fund these

| Role | Address | Write |
|------|---------|-------|
| Bootstrap mint pool | [`0x619D5a645e416c7aCf96a04F5c490AACAA887153`](https://sepolia.etherscan.io/address/0x619D5a645e416c7aCf96a04F5c490AACAA887153) | `deposit()` |
| Global sponsor pool | [`0x69d5Bae544913fA7840cDD2B7F99073f688c9460`](https://sepolia.etherscan.io/address/0x69d5Bae544913fA7840cDD2B7F99073f688c9460) | `deposit()` |
| Global paymaster | [`0x30904d91BeD6EeB720499A48d8840B483369637d`](https://sepolia.etherscan.io/address/0x30904d91BeD6EeB720499A48d8840B483369637d) | `deposit()` → EP |

### Squad — fund these (shared)

| Role | Address | Write |
|------|---------|-------|
| Squad paymaster | [`0x734Cd82B6732f2067De52A3B9F6a5f86843ee424`](https://sepolia.etherscan.io/address/0x734Cd82B6732f2067De52A3B9F6a5f86843ee424) | `deposit()` → EP |
| Squad sponsor factory | [`0xEd1dAd3d42159CA504e86151beAfBce6c86f86ae`](https://sepolia.etherscan.io/address/0xEd1dAd3d42159CA504e86151beAfBce6c86f86ae) | `addPaymasterStake(uint32)` |

### Shared EntryPoint (read deposit / `depositTo`)

| Role | Address |
|------|---------|
| EntryPoint v0.7 | [`0x0000000071727De22E5E9d8BAf0edAc6f37da032`](https://sepolia.etherscan.io/address/0x0000000071727De22E5E9d8BAf0edAc6f37da032) |

Same EP for global and squad. Check prepaid gas with `balanceOf(paymaster)` on the EP page (Read Contract), or send `depositTo(paymaster)` with value.

**Per-parent squad pool** is the sponsor **clone** pool for that squad — not in the address book. Use Treasury in-app, or the clone address from `squad_infra` / Deploy Governance after create.

## Global stack (`globalUsernameSponsor`)

Needed for username claim/rotation and global topHat factory/gov sponsorship.

| # | Contract | Fund how | Role |
|---|----------|----------|------|
| 1 | `bootstrapMintPool` | `deposit()` | First username `claim()` (`bootstrap` path) |
| 2 | `globalSponsorPool` | `deposit()` | Post-mint member writes; global topHat factory/gov |
| 3 | `pactoGlobalPaymaster` | `deposit()` → EntryPoint (+ stake if required) | Bundler prepaid gas for every global UserOp |

- First bootstrap claim only needs **#1 + #3**. Empty global pool does not block first claim.
- Full global sponsorship (rotate + 0-ETH factory/gov) needs **all three**.
- Upstream: `pnpm fund:paymaster:sepolia` in pacto-username-nft for PM deposit/stake.
- EIP-7702 **activation** gas is ops EOA — not drawn from either pool.

## Squad stack (`squadSponsor`)

Needed for per-parent squad-sponsored gov writes (crew bootstrap, hats, etc.).

| # | Bucket | Fund how | Scope |
|---|--------|----------|-------|
| 1 | Shared paymaster EntryPoint **deposit** | `paymaster.deposit()` or `EntryPoint.depositTo(paymaster)` | Once per chain / paymaster |
| 2 | Shared paymaster EntryPoint **stake** | `factory.addPaymasterStake` (≥0.1 ETH, delay ≥1 day on Sepolia) | Once per chain / paymaster |
| 3 | Squad sponsor **pool** | Treasury / `sponsor.pool().deposit()` | Per parent (clone) |

Do **not** put EP deposit ETH in the squad pool. Symptom map: [OPERATOR_SMOKE.md](./OPERATOR_SMOKE.md) (`PAYMASTER_DEPOSIT_LOW` vs `SPONSOR_POOL_LOW`).

## Totals for “everything sponsored works”

| Stack | Contracts / buckets to fund |
|-------|-----------------------------|
| Global | **3** — bootstrap pool, global pool, global paymaster (EP deposit ± stake) |
| Squad | **3** — shared PM deposit, shared PM stake, each parent’s sponsor pool |
| Combined | **6** distinct funding targets (global PM ≠ squad PM) |

Squad paymaster is irrelevant to username claim. Global paymaster is irrelevant to squad-pool UserOps.

## Quick checks

```bash
BOOK=src/lib/evm/pacto-protocol-addresses.json
SEPOLIA_RPC="${SEPOLIA_RPC:?}"

# Global
BOOTSTRAP=$(jq -r '.networks.sepolia.globalUsernameSponsor.bootstrapMintPool' "$BOOK")
GLOBAL=$(jq -r '.networks.sepolia.globalUsernameSponsor.globalSponsorPool' "$BOOK")
GPM=$(jq -r '.networks.sepolia.globalUsernameSponsor.pactoGlobalPaymaster' "$BOOK")
GEP=$(jq -r '.networks.sepolia.globalUsernameSponsor.entryPoint' "$BOOK")
cast call "$BOOTSTRAP" 'spendablePoolWei()(uint256)' --rpc-url "$SEPOLIA_RPC"
cast call "$GLOBAL" 'spendablePoolWei()(uint256)' --rpc-url "$SEPOLIA_RPC"
cast call "$GEP" 'balanceOf(address)(uint256)' "$GPM" --rpc-url "$SEPOLIA_RPC"

# Squad shared PM
SPM=$(jq -r '.networks.sepolia.squadSponsor.paymaster' "$BOOK")
SEP=$(jq -r '.networks.sepolia.squadSponsor.entryPoint' "$BOOK")
cast call "$SEP" 'balanceOf(address)(uint256)' "$SPM" --rpc-url "$SEPOLIA_RPC"
```

Typical smoke top-ups: pools **~1 ETH** each; each paymaster EP deposit **≥0.1 ETH** (enough that deposit ≥ UserOp `maxCost`); squad stake **≥0.1 ETH**.

## Related

- [PACTO_SQUAD_SPONSOR.md](./PACTO_SQUAD_SPONSOR.md) — squad PM deposit/stake cast commands
- [USERNAME_NFT.md](./USERNAME_NFT.md) — global vs squad path order
- [SPONSORED_USEROP_7702.md](./SPONSORED_USEROP_7702.md) — transport + bootstrap fund matrix
- [OPERATOR_SMOKE.md](./OPERATOR_SMOKE.md) — runnable Sepolia checklist (§1 squad, §10 username)
