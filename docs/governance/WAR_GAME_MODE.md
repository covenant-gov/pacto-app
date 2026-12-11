# War-game mode

Practice stack for Pacto Gov: same protocol, accelerated timings, **Sepolia only**. Real governance stays on the production `pacto_gov` singleton and `NavePirataRegistry`.

Public rules: [Wargame](https://covenant-gov.github.io/pacto-app/wargame/) on the download site. App surface: `#governance` → **Wargame** (practice). Internal routing id remains `__gov_practice__`.

## Settled product decisions

These close the research questions in GitHub #138. Do not re-open them as “first-deploy-only” or “replace the live stack.”

**Coexistence.** Parallel throwaway stack on **WarGameRegistry**. It must not occupy the `pacto_gov` SQLite singleton, Launchpad “Deployed,” or production `NavePirataRegistry`. Redeploy retires the previous Active game stack; it does not unwind real gov.

**Config.** Production deploy defaults stay **7 days** crew-change delay / **7 days** proposal expiry / **Majority (51%)** / **3000 bps** quorum. War-game defaults are **5 minutes**, customizable down to **1 minute** (`MIN_GOV_DELAY`). Clients may customize both duration knobs and TA vote mode / quorum. At factory init, `proposalExpiry` also seeds Mutiny `mutinyExpiry` and Quartermaster `crewOffboardExpiry`.

**Copy.** Official name **war-game mode**. Public label **Wargame** with secondary **Practice governance**. Internal stack id **`__gov_practice__`** (not a sidebar slug). Any member may start; the starter is captain. After deploy, the captain may randomize from Mutiny among other crew-hat wearers. Sponsor and Squad Admin deploys have no timing knobs.

## What is not this stack

- Mutiny passes when the crew passes the mutiny vote at the squad's **quorum**, which is configurable per squad (majority, 51%, or lower). It is independent of the TA Majority / Quorum switch.
- Crew-led offboard is always **quorum-of-cast** on Quartermaster, independent of that switch.
- Hide/archive of the Wargame stack and in-app video are out of scope for the first cut.

## App surfaces

| Surface | Role |
|---------|------|
| Status checklist | Encourage “Deploy wargame” before real gov; not a hard gate. After deploy, Live stack shows “Open Wargame” and Wargame stack shows “Redeploy wargame” — never both. Production “Deploy Squad governance” / “Deploy Squad admin” rows live on the Live stack only |
| `#governance` → Wargame | Header context switch (not a sidebar row); Sepolia + Active game infra; `openSquadWargame` selects `__gov_practice__` under the hood |
| `#announcements` | Deploy / retire / redeploy fan-out so all members sync the row |
| Launchpad | Unchanged production singleton |

Local infra type is `pacto_gov_wargame`. Do not dual-read it as `pacto_gov`.

## Deploy (Sepolia)

`deploy_war_game_for_parent` is member-gated, not captain-gated. It always uses Sepolia, even when the Status tab network is something else. MLS `squad_network_updated` practice is applied only when it matches the operator default or on-chain `pacto_gov_wargame`.

Sequence: `deployNavePirata` with `stackKind = WarGame` and `squadId = keccak256(parentId)`; then `createWarGameSponsor(parentSquadId, topHatId, WarGameRegistry, [])` with the wizard deposit. The factory does **not** register `parentSquadId`. After live sponsor exists, war-game deploy is allowed when `createWarGameSponsor` leaves `squads(keccak256(parentId))` unchanged. Live `#governance` sponsor is a later Launchpad hats `createSquadSponsor` into that empty parent slot. Do not MLS-announce a parent Ext as live `sponsor`.

War-game-first is intended. Round clones live at `warGameSquadId(parent, round)` and are eligible as **war-game hat wearers** on `WarGameRegistry`. Finish sponsor / Deploy Governance after a war-game must **not** `postInitialize` a parent Ext — the parent slot is empty, so hats `createSquadSponsor` is the live path.

### Sponsor pool

War-game rounds do **not** each get a separate ETH vault. The squad’s primary `SquadSponsorPool` (one per parent per chain) holds deposits and shares. Each `createWarGameSponsor` deploys a **new** eligibility clone for that round and wires it into the pool’s `wargame` spend slot (overwriting the prior Active round). The live Ext/hats clone, when present, occupies `defacto` on the **same** pool. First create for a parent get-or-creates the primary pool; wizard `msg.value` credits that parent pool. Redeploy leaves prior round clones factory-registered but unslotted (they cannot spend). Depositors withdraw leftover shares from the **parent pool** (`sponsor.pool()` / `factory.poolOf(parentSquadId)`), not from a retired clone. Normative detail: [PACTO_SQUAD_SPONSOR.md](../wallet/PACTO_SQUAD_SPONSOR.md) and upstream `DESKTOP_CLIENT_INTEGRATION.md` / TECH_SPEC D1.

Global username sponsorship (`SponsorPolicyRegistry` / global paymaster) is a separate path. `pacto-gov` may index war-game topHats/modules there; that does not replace the squad pool.

### Active row, Treasury, and hub

The Active row payload includes `status`, `round`, `gameSquadId`, `sponsor`, hats `variant` (`sponsor`), optional `retiredSponsor`, and `priorRounds` snapshots of earlier Active games (newest 300 kept; ingest hygiene, not a browsable archive). After `deployNavePirata` and before `createWarGameSponsor`, the same row stores a `pendingNext` checkpoint (first deploy may be `status: pending_sponsor`) so a retry resumes tx2 instead of minting a new CREATE2 salt. `pendingNext` is local-only: MLS ingest strips it from incoming announces and same-round merges keep the stored checkpoint. Resume corroborates `WarGameRegistry.deployment(topHatId)` (deployer + modules) before signing tx2. Redeploy upserts the same row after copying the outgoing Active payload into `priorRounds`. Ingest of `war_game_updated` is **monotonic on round**: an older MLS announce cannot replace a newer Active row (it may only append to `priorRounds`). The hub always shows the Active round; the round number is display-only. Retired games are not browsable. War-game UserOps encode `gameSquadId` (factory `warGameSquadId(parent, round)`), not `keccak256(parentId)`. Deploy, redeploy, and retire fan out on `#announcements` as `war_game_updated`.

Wargame Treasury binds `payload.sponsor` (the Active round **eligibility clone**), never a live `sponsor` row. Wargame Treasury, Crew, and deposit/withdraw resolve `factory.squads(gameSquadId)` when the explicit clone is that round address; they never treat `squads(parentKeccak)` as the wargame clone. Treasury balance is `clone.spendablePoolWei()` (forwards to the shared parent pool); deposits and withdraws go to `clone.pool()` (that same vault), not `totalShares()` on the eligibility clone.

The Wargame hub reads role hat IDs from **WarGameRegistry**; live `#dashboard` stays on **NavePirataRegistry**. MLS `war_game_updated` payloads are a sync hint only. Capability checks and sponsored UserOps corroborate module addresses against `WarGameRegistry.active(keccak256(parentId))` before routing a write onto the war-game hat tree. UserOps still encode `gameSquadId` (factory `warGameSquadId(parent, round)`), not the registry key.
