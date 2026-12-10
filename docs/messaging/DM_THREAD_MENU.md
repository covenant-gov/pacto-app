# DM thread options menu

Thread header kebab (⋯) for a Friends/Pinned/Pending DM: pin, nickname, copy npub, open wallet, view profile, notification level, timed mute, block, delete.

**Related:** [`OVERVIEW.md`](./OVERVIEW.md), [`DM_PINS.md`](./DM_PINS.md), [`docs/storage-layout/SQLITE_AND_FILES.md`](../storage-layout/SQLITE_AND_FILES.md).

---

## Mute vs notification level

| Control | Store | Effect |
|---------|-------|--------|
| **Notifications** (All / Mentions / Nothing) | `chats.notification_level` | Permanent preference for Interrupt routing |
| **Mute** (1h / 8h / 1w / until unmute) | `dm_chat_mutes.muted_until` + `duration` | Timed overlay; does **not** rewrite `notification_level` |

While a mute is active (`muted_until IS NULL` = until unmute, or `muted_until > now`), OS Interrupt banners for that chat are skipped in `notification/emit.rs`. The menu check is the stored `duration` for the whole window. Selecting that same duration again clears mute. A row with no `duration` and a timestamp shows no check. When mute expires or is cleared, the normal notification-level pill returns; the header shows **Muted** while mute is active.

## View profile

Opens a lightweight peer modal from local `$profiles[npub]` (avatar, verified name, about, copy npub). Soft `queueProfileSync` only — not the self Settings/Profile page.

## UI

- `DmThreadOptionsMenu` (runes) on shared `DropdownMenu` (Esc / arrows / Enter, focus restore to trigger).
- Pin row shows `{n}/5 · synced` (friends-only pin gate unchanged).
- Money / sync indicators stay in the header outside the menu.
