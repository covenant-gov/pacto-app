# MLS — invites and joining groups

How **Welcomes** (Kind **443**) move over **Gift Wraps (1059)** and how the app exposes **pending invites**, **resend**, and **accept**.

**Implementation:** `src-tauri/src/mls.rs`, orphan cleanup in `src-tauri/src/mls_orphan_reaper.rs`, Gift Wrap path in `src-tauri/src/lib.rs`, commands registered in `lib.rs`.

---

## 1. Two ways to add someone

| Path | Command / flow |
|------|----------------|
| **New group with members** | `create_group_chat` / `create_mls_group` — `engine.create_group` commits the group into the local MDK store first; group metadata (`mls_groups`) and the STATE chat are persisted next; **only then** are Welcomes gift-wrapped 1:1 via **`gift_wrap_to(trusted_relays::trusted_relays(), target_pubkey, welcome, …)`**. A delivery failure no longer aborts the create — it returns `Ok` with `GroupCreateOutcome.pending_invites`, and those npubs are recorded in the group's `pending_welcomes` column. |
| **Invite to existing group** | `invite_member_to_group` → refresh **KeyPackages** → `add_member_device` → engine **`add_members`** → publish **commit**; send Welcomes via Gift Wrap; **merge pending commit** locally |

Relays: Welcomes use the resolved **`trusted_relays::trusted_relays()`** set (not arbitrary relay lists).

---

## 2. Receiving an invite

1. Invitee must subscribe to **Gift Wraps** addressed to them (sync + live).
2. Unwrap; if inner kind is **`MlsWelcome`**: run **`engine.process_welcome`** on a **blocking thread** (MDK is not `Send`).
3. On success, emit **`mls_invite_received`** with **`wrapper_event_id`**, not a group id. The frontend reads pending Welcomes and requests bounded catalog discovery from existing squads for unmatched groups. It accepts an open-channel Welcome only after a catalog or channel notification establishes the association; unknown private groups remain unassociated. Bulk sync suppresses individual invite notifications, so reconciliation also runs after `sync_finished` and squad hydration.

Open-channel catch-up reports `missing_group_ids` only for catalogued open channels with neither local MLS membership nor a pending Welcome. The requester publishes a fresh KeyPackage before sending that signal. A responder with `inviteAccept` restores an already-rostered requester only for those explicitly missing groups and only when it is also that channel's MLS admin. Requests without the signal never revoke healthy roster members; closed channels are not catch-up targets.

---

## 3. Listing and accepting

| Command | Role |
|---------|------|
| **`list_pending_mls_welcomes`** | Returns **`SimpleWelcome`** rows: use **`id`** (inner welcome event id) for accept |
| **`accept_mls_welcome(welcome_event_id_hex)`** | Pass **`SimpleWelcome.id`**, **not** `wrapper_event_id` |

**Accept flow (high level):** `get_welcome` → `accept_welcome` → resolve engine vs wire group ids → persist **`mls_groups`** / clear **evicted** if re-invite → **`create_or_get_mls_group_chat`** → save chat.

---

## 4. Undelivered invites and resend

Persist-before-delivery is deliberate: by the time `create_group` reaches the Welcome loop, `engine.create_group` has already committed the group (and its epoch-1 commit) into the local MDK store. Aborting on a delivery failure would leave that commit behind with no `mls_groups` row, no chat, and no UI presence — an orphan the user can't see or retry. Persisting metadata + chat first, then attempting delivery, turns a failure into a visible **pending invite** on a real group instead.

| Piece | Shape |
|-------|-------|
| **`pending_welcomes`** | JSON array of npubs on the group's `mls_groups` row — the recovery handle |
| **`UndeliveredInvite { npub, reason }`** | Wire shape inside `GroupCreateOutcome.pending_invites` |
| **UI** | Members panel shows a pending badge per undelivered npub, plus a **Resend invite** action for admins |

**Resend mechanics:** a pending member already has an MLS leaf — the engine-side add succeeded, only delivery failed — so recovery is necessarily **remove-then-re-add**. `add_member_device` resolves this to `MembershipAction::Restore`, which mints a fresh Welcome at the group's **current** epoch. Replaying the original epoch-1 Welcome is deliberately not the mechanism: it would be unusable once the group has advanced past epoch 1, and persisting raw welcome rumors would add a new at-rest store of group secrets for no benefit.

A relay ACK is not recipient readiness. If a resend starts without a pending Welcome, it returns an actionable error directing the admin to **Restore access** after the recipient refreshes their KeyPackage; it does not claim delivery was repaired. A resend that observed a pending Welcome before waiting for the membership lock may succeed without another mutation only when that Welcome was cleared while it waited.

A resend skips the store-reset KeyPackage-freshness gate (`resolve_fresh_keypackage` / `keypackage_generation_advanced`) that a genuine "Restore access" call still applies. That gate compares the latest KeyPackage to the id this admin last **welcomed** for that owner (the `welcomed` index row). A refresh row, whose device id is the event it just fetched, is not a floor. No welcomed row yet accepts the latest KeyPackage unless this admin's own store-reset time floor applies. The gate still rejects a stale, pre-reset KeyPackage after a member wiped and re-created their MLS store — but a pending member never reset anything, so gating a resend on rotation would reject it forever. Resend still **fetches the latest** KeyPackage: the one recorded at create may already have been consumed.

**A wiped install** cannot open old welcomes: the KeyPackage private key died with `pacto-mls.db`. Recovery is admin-driven and sender-bound:

- **Eligibility:** After DM backfill the client plans a rejoin only for **received, undeclined** `squad_invite` DMs whose message id is in the persisted accepted-invite list, for groups it has not joined. When local state is gone too (no accept record), the recovered invite card offers **Already a member? Request restore**, which plans that one squad on user action. Targets are the invite's `admitterNpubs` (capped at 3) plus the DM peer.
- **Request:** `squad_rejoin_request` goes by DM to **one target per attempt**, rotating, with exponential backoff (45s doubling, capped at 6h), an attempt cap of 64 (about 14 days of continuous running), and a **14-day** TTL from creation. A send that throws re-arms the backoff but does **not** spend an attempt, so an offline or relay-starved client cannot exhaust its budget against requests nobody received. Attempts count only while the app runs. An expired request is kept as a **tombstone** so a kicked, departed, or long-gone member does not DM admitters on every launch; tombstones are capped separately from live rows, because evicting one resurrects its request.
- **Scheduling:** The retry timer wakes at the earliest moment a request is actually due (or at the TTL that tombstones it), not on a fixed interval. Channel-phase rows schedule nothing: later welcomes arrive on `mls_invite_received`. A row whose restored channels are all in is dropped after a 10-minute grace for the admin's per-channel DMs, rather than idling for the full 24-hour window.
- **After expiry:** Automatic retries stop and the member's client no longer auto-accepts that squad's welcome. An admin can still run **Restore access** on the announcements members panel at any time; the welcome then appears as a normal pending welcome the member accepts by hand. The invite card's **Request restore** link starts a fresh request, but it renders only while the invite is pending, so a member whose invite is recorded as accepted has no in-app way to restart an expired request (known gap).
- **Admin:** The receiving device acts only if the DM **sender equals `requester_npub`**, it is an MLS admin of the announcements group (`admin_pubkeys`), and the requester still has a leaf; a requester with no leaf is ignored, so a kick is not undone. It runs squad-level restore (remove the stale leaf and add a fresh welcome for announcements; for every other channel where that npub still has a leaf and this device admins; for open channels they are missing) and sends a `channel_in_squad` DM per restored channel. A restore for the same squad and requester is deduped for 10 minutes, and a sender whose ask was **rejected** waits 30 seconds before the device spends another MLS member read on them. There is no relay: if no admitter is online the request waits for the next retry.
- **Auto-accept:** The wiped client accepts only welcomes whose `welcomer` is a request target, or the welcomer that restored announcements for that squad's channel welcomes. After announcements join, the row stays in a 24-hour channel window so later channel welcomes are accepted. Old channel messages stay unreadable.
- **Members panel:** **Restore access** on the **announcements** members panel runs the squad-wide restore above; on a channel's panel it restores only that channel (channel admins who are not announcements admins cannot restore the squad). Every successful re-add bumps the group's membership version and refetches its member list, so the open panel repaints. A restore that is already in flight or inside its 60-second cooldown returns a skipped status and the panel shows an "already in progress" toast instead of a success toast; those cooldowns are cleared on logout or account switch.

**Squad layer (consent-first):** Creating a squad builds a **creator-only** announcements MLS group (`create_group_chat` with empty `member_ids`). Selected contacts are invited afterward via `sendConsentFirstSquadInvite` (`inviteId` + `admitterNpubs` + `squad_outbound_invite` announce + DM). MLS-add runs only after the invitee Accepts (admit pipeline). The Join inbox Nostr identity is never an MLS leaf.

**About → Pending:** Settings About shows a unified pending list under Invite: outbound `squad_outbound_invite` rows (**Invited**) and Commons join requests (**Requested**). Cancel publishes `squad_outbound_invite_revoked` on announcements; admitters ignore later Accept for that `invite_id`. Invitee decline DMs `squad_invite_declined` to admitter npubs; an online admitter with `inviteAccept` publishes `squad_outbound_invite_declined` on announcements (same closed set as revoke). The invitee cannot post to announcements MLS before admit. If no admitter is online, the Invited row stays until one receives the decline DM. Rows also clear when the invitee is already on the roster or after a successful admit.

**Decline handling rules:**

- The decline DM sender must equal `invitee_npub`, and the claim must match a known outbound invite. A claim for an already-admitted invite is ignored.
- An admitter without `inviteAccept` does not publish. When the squad is not yet loaded locally (right after login), the handler waits up to 10 seconds for it, then drops the claim.
- Several online admitters may each publish a decline; duplicates are idempotent. Within one client, a second claim is skipped once the invite is closed.
- The announcements payload carries `invitee_npub`, so every squad member sees who declined. The Invited row was already squad-visible.
- History replay (cold start) gates `squad_outbound_invite` announces on the author's current `inviteAccept`. A forged announce is dropped, so it cannot be admitted. Privilege is read at replay time, not at message time; an announce from an author who has since lost the flag is dropped, and one from an author who gained it later is accepted. With no SquadAdmin configured, the invite gate allows everyone. `squad_outbound_invite_revoked` and `squad_outbound_invite_declined` stay applied when the close has an author, even if that author has since lost `inviteAccept`, is unbound, or the privilege read fails. A close with no author is dropped. Live ingest still gates invite, revoke, and decline on current `inviteAccept`. Live ingest drops closes from authors without `inviteAccept`; cold start applies any authored close because publish-time privilege is not stored on the row (only the MLS author npub is).

**Resend:** After admit, if Welcome delivery fails, Members shows a pending badge. **Resend invite** remove-then-re-adds (Restore) and sends a fresh consent-first DM so Accept still works if the Welcome is late. Channel create still sends the under-the-hood `channel_in_squad` notify to selected members.

**Partial-failure state:** if a resend's remove commits but the re-add fails, the member ends up outside the group while still flagged pending in `pending_welcomes`; the panel keeps them visible so the admin can retry rather than silently dropping them.

---

## 5. Orphan reaper

`src-tauri/src/mls_orphan_reaper.rs` deletes local MDK engine groups that have no matching `mls_groups` row — state a prior release's abort-on-delivery-failure path could leave behind (engine commit landed, metadata never did). `engine.delete_group` is local-only, so reaping has no protocol side effects.

`MLS_GROUPS_ENGINE_CREATE_LOCK` serializes the reap sweep against `create_group`'s engine-commit-then-first-persist window **and** `do_accept_mls_welcome`'s accept-then-persist window, so a just-created or just-joined group is never mistaken for an orphan mid-write. The reaper runs from `sync_mls_groups_now`'s sync-all branch (startup, relay reconnect) with a cooldown between passes, refuses to delete anything when the metadata table reads empty while the engine store is not (that's a broken read, not real orphans), and matches engine/metadata hex ids case-insensitively.

---

## 6. Frontend hooks

| Event | Use |
|-------|-----|
| **`mls_invite_received`** | Refresh pending invites list |
| **`mls_group_initial_sync`** | Creator after group create |
| **`mls_group_updated`** | Member list / metadata changed |
| **`mls_group_metadata`** | Group metadata (including `pending_welcomes`) changed; payload is `{ metadata: { group_id, ... } }` |

**Squad / product layer:** Pacto may also send a **DM** with a structured **`squad_invite`** (or similar) payload so the UI can show an invite card; Accept should still call **`accept_mls_welcome`** with the pending welcome **`id`** matching the **`groupId`** in the card. Grep `squad_invite` / `formatSquadInvite` in `src/` for the current shape.

---

## 7. Operational constraints

- **KeyPackages:** Inviting requires a published **KeyPackage** for the invitee's device; a missing KeyPackage still fails the invite outright with a "no keypackages" style error.
- **Delivery:** A Welcome gift-wrap failure after the engine commit no longer fails the invite; it degrades to a **pending invite** (see "Undelivered invites and resend" above) instead.
- **Privacy:** Welcome plaintext is only visible to the invitee; other members see the **commit** updating the tree.

---

*Condensed from internal MLS invite flow notes.*
