# DM composer

Shared composer (`MessageInput` via `MessageShortcutComposer`) for DMs and squad channels. This note covers the thread chrome restored with the DM redesign. Send, edit, attachments, and GIF disclosure are unchanged.

**Related:** [`OVERVIEW.md`](./OVERVIEW.md), [`GIF_PROVIDER.md`](./GIF_PROVIDER.md), [`ATTACHMENTS.md`](./ATTACHMENTS.md).

---

## Footer

The row always shows **Enter to send · Shift+Enter for a new line**.

- **DM** (no squad id): **End-to-end encrypted (NIP-17)**.
- **Squad channel:** **End-to-end encrypted**, without a NIP-17 label.

## Mentions

- **Squad:** `@` still opens the roster picker and `onSendMentions` still builds the mention envelope.
- **DM:** `@` opens a one-person picker for the peer and inserts `@alias` as plain text. It does not write a mention envelope.

## GIF and hover actions

GIF search stays behind the Klipy disclosure. Message hover shows quick reactions, Reply, Copy, Save to docs (squad only), Edit (own message, edit window), and more, which opens the existing actions menu. Reaction chips and reply-quote jump are unchanged.
