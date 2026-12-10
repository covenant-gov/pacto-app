# DM pins

Friends-only pin list for direct messages: **up to 5**, ordered by last activity (same as Friends). Local-first; synced across devices with an encrypted replaceable Nostr event.

This is **not** a DM rumor. Kind **30078** typing indicators still travel inside gift wraps / MLS. Pin prefs are a separate parameterized replaceable event the user publishes to themselves.

## Rules

- Only **friends** (both sides have messaged, not blocked) can be pinned. Pin is not offered on Requests or Pending.
- Cap **5**. At the cap, Pin is disabled with “Unpin one to pin another (5/5)”.
- Pinned order is last activity, not a manual rank.

## Wire

| Field | Value |
|-------|--------|
| Kind | **30078** (`ApplicationSpecificData`, NIP-78) |
| `d` tag | `pacto:dm-pins` |
| Other tags | `encrypted` (empty) |
| Content | NIP-44 ciphertext of a JSON array of npubs, encrypted **to the user’s own pubkey** |
| Relays | Trusted set (`trusted_relays()`) |

Last-write-wins by event `created_at`. The whole list is replaced; devices do not merge pin sets. A failed publish does not advance the cursor, so a strictly newer remote list can still replace the local one. After decrypt, the app drops non-friends (when chat flags are known) and keeps at most 5 (highest `lastAt` wins).

Commands: `publish_dm_pins`, `fetch_dm_pins` (`src-tauri/src/dm_pins.rs`).

## Local cache

`localStorage` key `pacto_pinned_dm_npubs_<npub>` (`PINNED_DM_NPUBS_PREFIX` in `src/stores/dm.ts`). Pin/unpin writes this immediately, then publishes in the background. Fetch on post-login applies a newer remote snapshot. `clearAccountState` wipes the key and the in-memory set.

Existing local pins migrate on load: unknown npubs stay until DM chats hydrate, then non-friends and extras beyond 5 are dropped. A changed set is republished so other devices match.

## UI

Lucide `pin` on pinned sidebar rows and the thread header; `pin-off` for Unpin in the thread menu.
