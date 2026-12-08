# Sponsor funding (ops)

What must hold ETH for **sponsored UserOps** on Sepolia. Addresses: [`pacto-protocol-addresses.json`](../../src/lib/evm/pacto-protocol-addresses.json). After a factory / full-system cutover, re-fund the **new** paymaster and recreate squad clones — see [PROTOCOL_ADDRESS_BOOK.md](./PROTOCOL_ADDRESS_BOOK.md).

Pools ≠ paymaster EntryPoint deposit. Funding the wrong bucket does not fix `PAYMASTER_DEPOSIT_LOW`.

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
