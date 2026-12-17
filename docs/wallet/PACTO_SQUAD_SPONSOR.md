# pacto-squad-sponsor (external contract repo)

Squad-scoped **ERC-4337** gas sponsorship (paymaster + per-squad clone factory). Sources live upstream only — **not** vendored as a full contract tree in this app repo.

**Canonical source:** [github.com/covenant-gov/pacto-squad-sponsor](https://github.com/covenant-gov/pacto-squad-sponsor) (`dev` branch during active development). Desktop client guide: upstream [`docs/DESKTOP_CLIENT_INTEGRATION.md`](https://github.com/covenant-gov/pacto-squad-sponsor/blob/dev/docs/DESKTOP_CLIENT_INTEGRATION.md). Locked pool decisions: upstream [`docs/TECH_SPEC.md`](https://github.com/covenant-gov/pacto-squad-sponsor/blob/dev/docs/TECH_SPEC.md) D1 / D10.

## How Pacto uses it

| Concern | Where in Pacto |
|---------|----------------|
| Alloy bindings | `src-tauri/src/evm/contracts/pacto_sponsor/mod.rs` (clone + factory create/read; **not yet** `ISquadSponsorPool` / `poolOf` / `spendSlots` / `createFreshPool`) |
| Deploy + read | `squad_sponsor_deploy.rs` (Ext + hats), `squad_sponsor_deposit.rs`, `squad_sponsor_read.rs`, `squad_sponsor_ext.rs` |
| AuthZ helpers | `squad_sponsor_common.rs` (parent membership, duplicate preflight, signer wallet parse) |
| Sponsored gov writes | `sponsor_paymaster.rs`, `sponsor_userop.rs`, hooked from `gov_module_write.rs` |
| `paymasterAndData` encoder + vectors | `src/lib/evm/sponsor/` (vendored from upstream client fixtures) |
| Deployed factory / paymaster | [`pacto-protocol-addresses.json`](../../src/lib/evm/pacto-protocol-addresses.json) — see [`PROTOCOL_ADDRESS_BOOK.md`](./PROTOCOL_ADDRESS_BOOK.md) |
| Persistence | `db/squad.rs`: `squad_infra` SQLite rows (`infra_type: sponsor`) via `list_squad_infra` / `upsert_squad_infra`; `db/sponsored_fees.rs`: **sponsored fee ledger** `squad_sponsored_fee_usage` (per successful UserOp) via `list_squad_sponsored_fee_usage`. Commands remain exported through `crate::db`. |

**On-chain squad key:** `squadId = keccak256(utf8(parent_id))` where `parent_id` is the squad or network root id in the app.

### Primary pool and spend slots

Not a chain-wide ETH vault. Each **parent** (`parentSquadId = keccak256(parentId)`) gets **one primary `SquadSponsorPool`** per chain. ETH and share accounting live on that pool. Eligibility lives on **sponsor clones**. The paymaster only spends when the UserOp’s clone occupies a pool spend slot (`pool.spendSlots()`):

| Slot | Who occupies it | Create path |
|------|-----------------|-------------|
| `defacto` | Live / production Ext or hats clone at `parentSquadId` | `createSquadSponsor` / `createSquadSponsorExt` |
| `wargame` | Active war-game round clone at `warGameSquadId(parent, round)` | `createWarGameSponsor` (app path; Ext variant exists upstream) |

Live and war-game sponsorship for the **same** parent share that primary vault with different eligibility trees. A different parent gets a different pool. Sepolia is the same model as other chains. First create get-or-creates `factory.poolOf(parentSquadId)`; create `msg.value` credits the **parent pool**. Optional `createFreshPool` is an escape hatch (new empty vault; old shares stay on the old pool) — not the app default.

War-game rounds deploy a **new** eligibility clone each time and overwrite the `wargame` slot. Prior round clones stay factory-registered for history but are unslotted and cannot spend. Withdraw leftover shares from the **parent pool** (`sponsor.pool()` / `factory.poolOf(parentSquadId)`), not from a retired clone. War-game create never occupies production `squads[parentSquadId]`. Details and war-game deploy sequence: [WAR_GAME_MODE.md](../governance/WAR_GAME_MODE.md).

**Global username sponsorship** (`SponsorPolicyRegistry` / global paymaster in pacto-username-nft) is a separate funding path. It does not replace `SquadSponsorPool`.

**Default path:** Launchpad **Deploy Pacto Gov + squad sponsor** — Nave Pirata first, then `createSquadSponsor(squadId, topHatId, registry, [])` so eligibility is captain/crew hat wearers (pool `defacto`). **Initial pool deposit is optional (0 ETH)** — fund later from Governance → Sponsor treasury. Optional `bootstrapCrew` in the same wizard. If gov already exists and sponsor is missing, the same wizard finishes hats sponsor only (empty parent slot → `createSquadSponsor`; already-wired Ext or a hats clone stays `ALREADY_DEPLOYED`).

**Advanced Ext:** Launchpad **Advanced → Deploy squad sponsor (Ext)** — `createSquadSponsorExt(squadId, addressOwner)` with `addressOwner` = roster EVM; any parent member may deploy before Pacto Gov exists. Gas/deposit may come from Default; initial deposit is optional. An unwired Ext can later hats-wire via `postInitialize` (**`addressOwner` only**). After Pacto Gov exists, any member may deploy a hats-linked sponsor on an empty slot (Scenario A). War-game deploy does **not** create that parent Ext.

## Sponsored gas (gov writes + eligible factory deploys)

### Gov module writes

**Who pays gas?** For post-deploy gov module writes (`gov_module_write`), Pacto routes by eligibility and parent-scoped infra:

1. **Eligible username member** (`eligibleMember`): **squad pool (this parent)** → **global topHat pool** → **EOA** → fail (`SPONSOR_PATH_UNAVAILABLE`).
2. **Non-eligible:** **EOA** when funded → **squad pool** when roster is broke and sponsor exists → fail.

Squad sponsorship is **per-parent** — guest eligibility on squad A never bills squad A for operations in squad B.

### Factory deploys

`deploy_gas_router` uses the same eligible-member ordering with **no squad arm** (factories bill global topHat when eligible, else EOA). `msg.value` on create calls (optional squad sponsor deposit) still requires signer ETH; gas may be globally sponsored. Initial sponsor deposit **may be zero**; fund the parent sponsor pool later via Treasury.

Deploy modules wired: Nave Pirata, hats/ext squad sponsor, squad admin standalone, war-game sponsor, Safe proxy (when `parent_id` is set for roster/global path).

See [USERNAME_NFT.md](./USERNAME_NFT.md) (global topHat tiers) and [OPERATOR_SMOKE.md §11](./OPERATOR_SMOKE.md#11-zero-eth-username-onboarding-global-tophat).

### Legacy note (pre–topHat router)

Previously only gov writes could fall back to squad UserOps; deploy always required payer ETH. That v1 limitation is removed for eligible members with a funded global pool.

**Wallet model:** Pacto signs with the embedded **roster EOA** only. There is no “pick EOA vs smart-contract wallet” switch and no support for an external SCW (e.g. Safe) as the roster signer. On the sponsored path, if that EOA still has empty code, the client attaches an **EIP-7702** authorization so the bundler can temporarily set-code it to a shared account implementation (AA-compatible `execute`). That is not a different wallet product — same key, temporary bytecode for the UserOp. If the address already has code, 7702 auth is skipped.

### Sponsored fee ledger

On successful sponsored inclusion (`success: true` + bundler `actualGasCost`), `gov_module_write` inserts a row into `squad_sponsored_fee_usage` (actor npub/EVM, amount wei, selector/action, target, userOp/tx hash, parent, chain). Failed or reverted UserOps are not recorded as spent. Persist failures are logged and do not fail the write. Treasury UI lists via `list_squad_sponsored_fee_usage` (newest first, capped).

### Operator env

| Variable | Role |
|----------|------|
| `ALCHEMY_RPC_KEY` | Chain RPC URLs only (not the UserOp bundler) |
| In-app Pimlico key | **Preferred** — Settings → EVM → Sponsored gas (Pimlico); stored on the current account; overrides `.env` without restart |
| `PIMLICO_API_KEY` | Fallback sponsored bundler — builds `https://api.pimlico.io/v2/11155111/rpc?apikey=…` on Sepolia |
| `BUNDLER_RPC_URL` | Optional override of the bundler JSON-RPC URL (any EP v0.7 bundler; do **not** use Alchemy as bundler) |
| `PACTO_ERC4337_ACCOUNT_IMPL` | Optional override of the shared EIP-7702 set-code target (not pacto-gov; leave unset unless experimenting) |

In **debug** `tauri:dev` builds, the Rust backend loads repo-root `.env` into the process at startup (existing process env wins). Release builds expect secrets via the real environment. Vite still loads `.env` separately for the frontend.

**Bundler (Pimlico-first):**

```bash
PIMLICO_API_KEY=<KEY>
# → https://api.pimlico.io/v2/11155111/rpc?apikey=<KEY>

# Optional escape hatch (non-Alchemy EP v0.7):
# BUNDLER_RPC_URL=https://…
```

Confirm `eth_supportedEntryPoints` includes `0x0000000071727De22E5E9d8BAf0edAc6f37da032`. Pacto sponsorship uses **`PactoSponsorPaymaster`** (not a vendor gas manager); the bundler only submits UserOps. Sponsored UserOps clamp `maxPriorityFeePerGas` to at least **1 gwei** so common bundler prechecks do not reject near-zero RPC tip estimates.

Alchemy’s AA bundler echoes estimate ceilings and rejects with a verification-gas efficiency floor — use **Pimlico** (or another measuring bundler), not Alchemy, for `eth_sendUserOperation`.

### Protocol paymaster float and stake (once per chain)

Squad **sponsor pool** deposits (Treasury UI / `sponsor.pool().deposit()`) are **not** the same as the shared paymaster’s EntryPoint **deposit** or **stake**. Live pins: [`pacto-protocol-addresses.json`](../../src/lib/evm/pacto-protocol-addresses.json) `networks.sepolia.squadSponsor` and `erc4337.accountImplementation`. Update those through [PROTOCOL_ADDRESS_BOOK.md](./PROTOCOL_ADDRESS_BOOK.md), not by copying a package repo `full-system.json` by hand.

| Bucket | Who funds | Role |
|--------|-----------|------|
| Squad sponsor pool | squad (Treasury) | Reimburses paymaster after success (`spendGas`); validation uses `spendablePoolWei()` |
| Paymaster EntryPoint deposit | protocol / any wallet | Bundler prepaid gas (`paymaster.deposit()`) |
| Paymaster EntryPoint stake | protocol (FCFS `paymasterStaker` via factory) | Bundler reputation / ERC-7562; typical Sepolia floor **≥ 0.1 ETH**, delay ≥ **1 day** |

Ops one-pager (global + squad): [SPONSOR_FUNDING.md](./SPONSOR_FUNDING.md).

**Greenfield cutover:** a factory redeploy creates a new paymaster. Existing clones were initialized with the old paymaster — **recreate** the squad sponsor for the parent and replace stale `squad_infra` sponsor rows (no dual-read of old clones). Restart `pnpm tauri:dev` after address-book changes so Rust recompiles the embedded JSON. Sponsored writes preflight `clone.paymaster() ==` address book (`SPONSOR_PAYMASTER_MISMATCH` if not). Paymaster also requires EIP-7702 stubs to delegate to the allowlisted `PactoSimple7702Account` (`SS_Invalid7702Implementation` otherwise). Do **not** send UserOps at retired factories/paymasters listed in [PROTOCOL_ADDRESS_BOOK.md](./PROTOCOL_ADDRESS_BOOK.md).

Dev/protocol ops (no product UI) — Sepolia addrs from the current address book:

```bash
BOOK=src/lib/evm/pacto-protocol-addresses.json
FACTORY=$(jq -r '.networks.sepolia.squadSponsor.factory' "$BOOK")
PAYMASTER=$(jq -r '.networks.sepolia.squadSponsor.paymaster' "$BOOK")
EP=$(jq -r '.networks.sepolia.squadSponsor.entryPoint' "$BOOK")

# EP deposit (anyone)
cast call $EP "balanceOf(address)(uint256)" $PAYMASTER --rpc-url "$SEPOLIA_RPC"
cast send $PAYMASTER "deposit()" --value 0.1ether --rpc-url "$SEPOLIA_RPC" --private-key "$OPS_KEY"

# Stake via factory (first caller becomes paymasterStaker; min 0.1 ETH, delay ≥ 86400)
cast send $FACTORY "addPaymasterStake(uint32)" 172800 \
  --value 0.1ether --rpc-url "$SEPOLIA_RPC" --private-key "$OPS_KEY"
```

Unlock / withdraw stake or EP deposit: factory `unlockPaymasterStake` / `withdrawPaymasterStake` / `withdrawPaymasterDeposit` — **staker only**.

**EIP-7702 account implementation (Sepolia):** pinned in [`pacto-protocol-addresses.json`](../../src/lib/evm/pacto-protocol-addresses.json) as `networks.sepolia.erc4337.accountImplementation`:

| Address | Source | Notes |
|---------|--------|--------|
| `0x2E9156deE65d7946305C334824e2648Ff9128f45` | Pacto `PactoSimple7702Account` ([pacto-aa](https://github.com/covenant-gov/pacto-aa); IERC721/1155 receiver) | `entryPoint()` = EP v0.7; bare ECDSA over `userOpHash`; `execute(address,uint256,bytes)`; global + squad PMs read allowlist from `PactoProtocolRegistry` |

Sponsored UserOps against this impl must use **EntryPoint nonce key `0`**, **bare ECDSA `sign_hash(userOpHash)`** (65-byte signature — not EIP-191 `personal_sign`, not Alchemy MAv2 packing). Gas limits, lanes, and fees: [SPONSORED_USEROP_7702.md](./SPONSORED_USEROP_7702.md). `PAYMASTER_REJECTED` is only the unclassified leftover; call OOG / simulation revert / AA33 map to `USEROP_CALL_GAS`, `GOV_CALL_REVERTED` (or `MUTINY_*` when the revert selector is known), and `PAYMASTER_VALIDATION`. Paymaster requires `sender == member` for 7702 senders and that the set-code target matches the allowlisted impl.

Do **not** use eth-infinitism `Simple7702Account` at `0xe6Cae83BdE06E4c305530e199D7217f42808555B` — that impl’s `entryPoint()` is EP **v0.8**, incompatible with the Sepolia paymaster / EntryPoint v0.7 stack. Do **not** use Alchemy SemiModularAccount7702.

## Manual smoke (Sepolia)

See **[OPERATOR_SMOKE.md](./OPERATOR_SMOKE.md)** and **[ACCESS_CONTROL.md](../governance/ACCESS_CONTROL.md)**. After an address-book pin: full-restart Tauri, recreate squad sponsor clones on the **current** factory from the book, fund the parent sponsor pool, then **0 ETH roster → sponsored Bootstrap crew** (section 1).

## Out of scope here

EOA deploy affordability / deposit gas-reserve UX is a separate follow-on (not required for sponsored UserOp cutover).

## Related

- Sponsored UserOp transport (lanes, fees, L0–L4, Sepolia fund matrix): [SPONSORED_USEROP_7702.md](./SPONSORED_USEROP_7702.md)
- Nave Pirata / governance stack: [PACTO_GOV.md](./PACTO_GOV.md)
