# DM request inbox

Inbound-only DMs (the other side messaged; this device has not) land in **Requests**, not Friends. MLS welcomes are the **Squad invites** group on that same tab. **Pending** is unanswered outbound DMs.

## Accept

**Accept** (no reply) writes `dm_accepted_requests` and is OR’d into `has_from_me`, so the chat stays on Friends after restart. A reply also accepts: send already creates an outbound event. Deleting the chat removes that accept row. `dm_messaged_before` stays, so a later inbound message is a Request and can still be Known.

Decline deletes the chat (`startDeleteDmChat`). Block hides and keeps history. **Report spam** is local (`report_dm_peer`): block + hide, nothing published to Nostr.

## Preview

Opening a request mounts a text-only inspector (`DmRequestPreview`), not the full thread. No read receipts, typing, media, live links, wallet/invite cards, or Kind 0 fetch. Esc closes the pane. Requests never auto-open when you switch to the tab.

## Bulk

Known / Unknown / likely-spam rows have checkboxes and select-all-in-tier. MLS welcome cards are not in bulk. Likely spam starts collapsed every time the Requests tab opens; it never badges; rows older than 30 days are purged. Empty profile means a stored profile with no name, display name, or avatar; a missing profile row stays Unknown.

## Policy

Settings → Privacy **Who can message me**: Everyone → Requests (`everyone`, default), Squad members only (`squads`), No one new (`nobody`). A wrap denied by that setting is skipped locally and refetched when the setting is saved again. A failed policy read does not store the wrap. Blocked and Reported (local) lists offer Unblock. See [`docs/storage-layout/SQLITE_AND_FILES.md`](../storage-layout/SQLITE_AND_FILES.md) for the tables.
