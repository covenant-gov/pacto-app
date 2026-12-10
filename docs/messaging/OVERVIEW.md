# Messaging — DM vs MLS groups

End-to-end view of **direct messages** vs **MLS group** chats: same inner rumor kinds, different wire transport and chat identifiers.

**Related:** [`ATTACHMENTS.md`](./ATTACHMENTS.md), [`SYNC_STATUS.md`](./SYNC_STATUS.md), [`DM_PINS.md`](./DM_PINS.md), [`DM_THREAD_MENU.md`](./DM_THREAD_MENU.md), [`DM_COMPOSER.md`](./DM_COMPOSER.md), [`docs/nostr/ARCHITECTURE.md`](../nostr/ARCHITECTURE.md), [`docs/mls/`](../mls/), [`docs/storage-layout/`](../storage-layout/).

---

Pacto uses one **unified chat model** (`Chat` / `ChatType` in `src-tauri/src/chat.rs`). What differs is **how events arrive on the wire** and **what string identifies the conversation**.

---

## 1. NIPs and kinds (summary)

| Layer | DMs (private) | MLS groups |
|-------|----------------|------------|
| **Wire transport** | **NIP-59** — Kind **1059** (`GiftWrap`), encrypted to recipient pubkey | Kind **444** (`MlsGroupMessage`); group = **`h` tag** (wire group id, hex) |
| **Inner payload** | NIP-17-style **rumors**: Kind **14** (text), **15** (files), **16** (edits), **7** (reactions), **30078** (typing), … | Same rumor kinds after MLS decryption |
| **Invites** | Kind **443** (`MlsWelcome`) **inside** a Gift Wrap (1059) | Same — welcome is not a normal DM rumor path |

Replaceable **kind 30078** with `d=pacto:dm-pins` is **encrypted pin prefs** (NIP-44 to self), not a typing rumor. See [`DM_PINS.md`](./DM_PINS.md).

**Conversation id**

- **DM:** the other user’s **npub** (`npub1…`).
- **MLS:** **group_id** (hex from `h` tag); does **not** start with `npub1`.

**Rule of thumb:** `receiver` / `chatId` for sends and listeners is **npub** for DM and **group_id** for MLS.

---

## 2. Backend differentiation

### Chat identity

- **`ChatType::DirectMessage`** — chat `id` = other user’s npub.
- **`ChatType::MlsGroup`** — chat `id` = `group_id` (hex).

Helpers: `Chat::is_mls_group()`, `Chat::new_dm`, `Chat::new_mls_group`.

### Sending (`src-tauri/src/message.rs`)

Entry points include **`message`** (text), **`file_message`**, **`voice_message`**, etc. The **`receiver`** argument is either an **npub** or a **group_id**.

1. If a chat already exists for `receiver`, use **`chat.is_mls_group()`**.
2. Else **`receiver.starts_with("npub1")` → DM**, otherwise treat as MLS group.

- **DM:** `state.add_message_to_participant(&receiver, msg)` → rumor → **Gift Wrap** published via `gift_wrap_to` on the **trusted set intersected with the live relay pool** (`message::gift_wrap_to_trusted_in_pool`, also used by DM typing indicators; Settings toggles that remove a trusted URL from the pool drop that URL from the publish target list). Success requires at least one ACK from that intersection. Text, file, GIF, reaction, and edit sends share one bounded retry (12 × 5 s); an empty intersection fails on the first attempt instead of retrying. Outbound DMs are **Pacto trusted-relay write only** — interop with clients that only read public relays is out of scope (send can report success while such a recipient never sees the wrap). Settings “default relays” still participate in gift-wrap **subscribe/fetch** for broader read coverage.
- **MLS:** `state.create_or_get_mls_group_chat` + `add_message_to_chat` → **`crate::mls::send_mls_message`** → Kind **444**.

### Receiving (`src-tauri/src/lib.rs`)

1. **Gift Wrap (1059)** — unwrap; if inner **MlsWelcome (443)** → MLS engine (e.g. `process_welcome`), emit **`mls_invite_received`**; else **DM rumor** → **`process_rumor`** with `ConversationType::DirectMessage` → **`message_new`** (`chat_id` = npub).

2. **MlsGroupMessage (444)** — read **`h`** → membership via **`db::load_mls_groups`** → MDK **`process_message`** on a **blocking thread** → **`process_rumor`** with `MlsGroup` → **`mls_message_new`** (`group_id`).

### Sync

- **DM:** `fetch_messages` loads Gift Wraps; **`handle_event`** fills state + DB. The windowed backfill loop and its `sync_progress` / `sync_slice_finished` / `sync_finished` events are documented in [`SYNC_STATUS.md`](./SYNC_STATUS.md).
- **DM delete:** UI removes the peer from Friends immediately; `delete_dm_chat` still records **`dm_deletion_cutoffs`**, purges local chat/events (already-missing chat is success), and gift-wrap ingest discards wraps with rumored `created_at <= deleted_at` (both inbound and outbound). Open-conversation loads ignore results for deleted or deselected peers; in-flight `message_new` does not rehydrate a peer while delete is running. Unexpected backend failures restore the row and reselect it if it was the open thread. Later messages land as **Requests** until the user sends again, unless **Who can message me** drops the sender. Delete also removes **`dm_accepted_requests`**, so an accepted chat does not return to Friends on the next inbound message. Blocked peers still take precedence over the cutoff. Outbound history is remembered in **`dm_messaged_before`** so a returning request can still be Known.
- **Request trust:** inbound-only DMs get a **`dm_request_meta`** row (`first_seen_at` + `known` / `unknown` / `spam`). Spam-tier rows older than 30 days are deleted on startup/daily purge using the same cutoff path. MLS welcomes are the **Squad invites** group on the Requests tab; Pending is unanswered outbound DMs. **Accept** (or a reply) persists via **`dm_accepted_requests`** so Friends survives restart without an outbound event. Deleting the chat removes that row. The open request is a text-only preview (no receipts, media, or live links). Bulk Accept / Decline / Block and local **Report spam** (`report_dm_peer`, no Nostr publish) are documented in [`DM_REQUESTS.md`](./DM_REQUESTS.md).
- **Row preview:** each DM chat stores `last_message_preview`, `last_message_at` (unix ms), and `last_message_from_me` on the chat row. Friends, Pinned, and Pending show that line plus a relative time. The text is one line with URLs removed, or a token: `photo`, `file`, `gif`, `wallet`. Hidden protocol rows are skipped. An unaccepted request stores the oldest inbound line instead (URLs stay as text, no time on the row). Send, receive, and edit update the columns. A background pass after `init_finished` fills chats that are still null, then emits one `dm_row_previews` batch. The sidebar reads `dmChatsByNpub` only.
- **Who can message me** (`settings.dm_message_policy`, default `everyone`): `squads` stores new senders only when they share an MLS squad or an existing DM chat remains; `nobody` stores only existing chats. A denied wrap is recorded in **`dm_policy_skipped_giftwraps`** and is not stored. Saving the setting clears that list and refetches those wraps. A policy read error does not store the wrap and does not mark it skipped. Blocked peers and deletion cutoffs still use **`discarded_giftwraps`**.
- **MLS:** after DM sync / init, **`sync_mls_groups_now`** (per-group cursors, Kind 444 history).

### Edits

Kind **16** rumors reference the original with an `e` tag and ride the same transport as text (gift wrap or MLS). Only the author may edit, and only with an edit stamped no earlier than the original and within **`EDIT_WINDOW_SECS`** (60 s) of it; `edit_message` rejects later edits, and every receive path (live DM, live MLS, sync, and SQLite materialization in `get_message_views` / reply previews) drops edits from anyone else, from another chat, or stamped outside the window. A row with no stored sender npub (older group rows can lack one) is editable only by the peer of a DM; in a group it accepts no edits from others. The signed `created_at` window is also bounded by local first receipt: the edit's persisted `received_at` must be no later than the original's persisted `received_at + 60,000 ms`, with no grace period. Missing original rows or receipt evidence reject the edit. An edit received before its original can still qualify once both rows exist. Live DM, live MLS, MLS sync, outgoing saved views, reconstruction and reply previews use these checks; exact event-ID replay guards and `INSERT OR IGNORE` preserve the first receipt across replay and restart. This strict local cutoff can discard legitimate offline edits. V7-migrated rows have `received_at` derived from the sender timestamp rather than a local first receipt. Their retained `messages` rows identify them, and all edits to those originals are rejected. Own edits capture their first-seen time and pass the persisted-original checks before publication, then retain that receipt after relay ACK. Edits carry the existing `ms` tag so same-second reversions have distinct IDs and preserve their timestamps on reload. History stays on the message (`edit_history`). Clicking the edited timestamp opens a scrollable popover with the original and every edit in chronological order, including the current version. Each edit shows a word diff from the previous version; rewrites that retain fewer than half the words, and large diffs, show the complete text instead. Escape or clicking outside dismisses the popover.

In DMs and squad channels, pressing Up Arrow in an empty composer opens the latest eligible own text message in the visible timeline. Typed drafts (including whitespace), active replies, pending attachments, modifier keys and IME composition leave Up Arrow unchanged; mention suggestions keep their normal keyboard navigation. The shortcut uses the same one-minute edit window and inline editor as the message menu. Enter saves, Escape cancels, and either successful save or cancellation returns focus to the composer. Changing conversations or virtual channels closes a shortcut-opened editor.

### In-memory state

**`STATE`** (`ChatState` in `lib.rs`): DMs keyed by npub; MLS by `group_id`. Durable chat/event/message rows and materialized views live in **`src-tauri/src/db/messaging.rs`**, behind unchanged **`crate::db`** APIs — see **`docs/storage-layout/`**. MLS announcement persistence and squad side-effect dispatch live in **`src-tauri/src/db/squad.rs`**.

---

## 3. App flows (concise)

### DM

1. Open chat: use **npub** as id; load via `get_message_views` / event cache with **`chatId: npub`**.
2. Send: **`invoke('message', { receiver: npub, content, repliedTo })`** (plus file/voice commands as needed).
3. Receive: listen **`message_new`** — `payload.chat_id` is npub.

### MLS group

1. List/open: **`list_mls_groups`**, chats from **`init_finished`** with `chat_type` MLS; **`list_pending_mls_welcomes`** for invites.
2. Accept: **`accept_mls_welcome`** with **inner welcome id** from `SimpleWelcome.id` (not `wrapper_event_id`).
3. Send: **`invoke('message', { receiver: group_id, … })`**.
4. Receive: **`mls_message_new`** — `payload.group_id` matches chat id.

### MLS state reset after the MDK upgrade

The app's message rows and channel metadata survive the MDK 0.8.0 upgrade, but legacy cryptographic group state does not migrate. An affected channel therefore replaces its composer with a persistent explanation. With two or more last-known admins it names the npub and resolved display name of each person who can restore access (via **Members → Restore access**, which re-runs `invite_member_to_group` so the backend remove-then-re-adds); with exactly one recorded admin it explains that the squad must be re-created; with no harvested record it says that no restorer can be identified.

**Rollout:** multi-admin squads must upgrade co-admins one at a time so someone still holding live group state can restore the others. If every admin upgrades before any restore, the squad cannot be recovered and must be re-created (same outcome as a sole-admin squad).

**Archives:** the pre-upgrade `mls/` directory is kept on disk for about seven days for troubleshooting. Retention is not revocation — archived credentials remain valid on the live group until an upgraded admin runs restore (remove-then-re-add), or members abandon the old channel after re-creating. Deleting the archive later does not invalidate a leaf the group still honors.

The backend command **`get_mls_store_reset_state`** hydrates this state on account load, and **`mls_store_reset`** updates it in an open session. Accepting a fresh welcome removes that group from the lost-state set, emits the updated state, restores the composer without a relaunch, and resumes participant synchronization. Pending invitations from the archived store are re-fetched by exact Gift Wrap id.

---

## 4. Events and commands (quick reference)

| Purpose | Event / command |
|--------|------------------|
| DM new message | **`message_new`** — `{ message, chat_id }` (`chat_id` = npub) |
| Group new message | **`mls_message_new`** — `{ group_id, message }` |
| Send text | **`message`** — `receiver` = npub or `group_id` |
| Init payload | **`init_finished`** — `{ profiles, chats }` |
| Background sync | **`fetch_messages`** — Gift Wraps; triggers MLS sync when appropriate |
| MLS invite | **`mls_invite_received`** — refresh **`list_pending_mls_welcomes`** |
| MLS reset state | **`get_mls_store_reset_state`** hydrates; **`mls_store_reset`** pushes replacements |
| Typing | **`typing-update`** — `conversation_id` is npub or `group_id` |
| Reaction | **`react_to_message`** — `chatId` = npub or `group_id` |
| Edit | **`edit_message`** — `chatId` = npub or `group_id`; result arrives as **`message_update`** with `edited` + `edit_history` |

Exact payload shapes: grep `emit(` / command names in `lib.rs` and `message.rs`.

---

## 5. Summary table

| | DM | MLS group |
|--|----|------------|
| **Kind on wire** | 1059 (Gift Wrap) | 444; 443 inside 1059 for welcomes |
| **Conversation / chat id** | npub | group_id (hex) |
| **Emit** | `message_new` | `mls_message_new` |
| **`chat_type`** | `DirectMessage` | `MlsGroup` |

---

## 6. Pulling from relays (DM)

Historical sync uses filters such as **`pubkey(self).kind(GiftWrap).since…`**; each event goes through **`handle_event`** → unwrap → DM or welcome branch. Dedup uses DB + **`wrapper_event_id`** where applicable. Details in `lib.rs` and `db/messaging.rs` (`save_event`, message existence checks).

---

## 7. Frontend shell (Svelte)

Tauri → UI events are registered in one place: **`subscribeAppEvents`** (`src/lib/app/tauri-subscriptions.ts`), mounted from **`src/routes/+page.svelte`**. DM invite accept flows live in **`src/lib/invites/accept-invite.ts`**. Account hydration runs via **`loadAccountState`** (`src/stores/persistence.ts`).

Full component and store map: [`docs/shell/LAYOUT.md`](../shell/LAYOUT.md).

---

*Consolidated from internal design notes; aligned with Pacto command names (`message`, not legacy `send_message`).*
