# Dashboard polls — MLS sync

Polls for a squad/network parent are **replicated across members** via the parent’s **`#announcements` MLS group**. Each device reads SQLite through Tauri (`list_dashboard_polls`); `localStorage` only caches the signed-in user’s last ballot (ordered option ids) per poll. A previous single-id hint is read as a one-element ballot. A Kind 444 send fails when no trusted relay accepts the wrapper, so the sender does not keep a replica the rest of the squad never received. A missed rumor is replayed when a member answers `squad_state_sync_request` with `tools`: the creator re-sends the poll, and each member re-sends their own votes. A repeat of the same poll does not add another announcements card.

`#tools` → Polls shows **Create Poll** and vote cards only — no chat timeline or composer.

**Sidebar badge:** `#tools` aggregates unseen poll creates, event cards, and doc cards (not MLS group unread shared with `#announcements`). Opening `#tools` → Polls clears the poll portion without marking the announcements MLS chat read. Each parent gets a persisted baseline at first sight (polls created before it never badge); creates that arrive while Polls mode is open are marked seen immediately. Marking seen never lowers a watermark, and overlapping replica updates (for example vote bursts) coalesce into one trailing refetch.

## Vote methods

The creator picks the method on create. It does not change later. A missing or unknown `vote_method` is **single**, so polls created before methods still tally as one choice.

| Method | Ballot | Score |
|--------|--------|--------|
| `single` (default) | exactly one option id | 1 per vote |
| `multi` | one or more option ids, no duplicates. Optional `max_selections` (1 through the option count). Omit it for no cap besides at least one. | 1 per selected option |
| `ranked` | ordered option ids, favorite first. `rank_limit` is `"all"` or an integer N from 2 through the option count. Top N may be shorter than N. Rank-all must list every option. | Borda with **k = ranks allowed** (N, or the option count when rank-all). Rank 1 scores k, rank 2 scores k−1, down to 1. A shorter top-N ballot still gives rank 1 the full k. Unranked options score 0. |

The ballot stays in the order the options were created. The standings list sorts by total weight, then label. Weight is the primary number. Multi also shows how many ballots selected the option. Ranked also shows how many ballots ranked it first. Those headcounts are not the score.

## Wire

- **Kind 30078** rumor with **`d` tag** `pacto_dashboard_poll` and JSON schema **`pacto.dashboard_poll.v1`**.
- **`create`:** visible row in **#announcements** (poll-created card); upserts poll definition in replica. **First create wins** for metadata if the same `poll_id` conflicts. Payload options stay `{id, label}`. Optional `vote_method` (`single` \| `multi` \| `ranked`), `rank_limit` (`"all"` or a number, ranked only), and `max_selections` (multi only). A plain single poll omits those fields. Its content hash stays `title|description|options`. Any other rule set appends method, rank limit, and cap, so a replay that changes the rules does not count as the same payload and does not add a second announcements card.
- **`vote`:** tally only — **no** announcement timeline row. **Last ballot wins** per `(poll_id, rumor author npub)`. New ballots are `option_ids` (ordered, no duplicates, every id on the poll). A rumor that only has `option_id` still counts, and only as a one-id ballot on a single poll. The replica stores that list in `dashboard_poll_votes.ballot_json`. Tools catch-up re-sends the full list, not one stripped id.

Squad group records (events, docs) reuse this pattern with their own `d` tags: silent ops behave like a vote (replica only, no timeline row, no new bucket) and their shelves read SQLite like `#polls`. See [Squad group records in the routing ADR](../mls/VIRTUAL_CHANNEL_ROUTING_ADR.md#squad-group-records-d-tagged-kind-30078).

## Code touchpoints

| Layer | Location |
|-------|----------|
| Parse / DB / commands | `src-tauri/src/dashboard_poll.rs` |
| Rumor ingest | `src-tauri/src/rumor.rs` (`process_dashboard_poll_rumor`) |
| Virtual bucket | `src-tauri/src/virtual_channel_bucket.rs`, `src/lib/mls/virtual-channel-bucket.ts` |
| UI | `#tools` → Polls: `DashboardPollsPanel` (Create Poll + vote cards only; no chat). Announce cards: `DashboardPollCreatedAnnounceBody.svelte` |
| Send helpers | `src/lib/api/nostr.ts` (`sendDashboardPollCreate`, vote) |

## Manual smoke

Two clients on the same announcements group: create each method → both see the announcement and the `#tools` Polls card; A votes → B’s weight updates without a new feed line; A changes ballot → B updates. For ranked top-three of ten, weights are 3 / 2 / 1. A ballot that only ranks a favorite still gives that option 3.

## Related

- [`docs/messaging/OVERVIEW.md`](../messaging/OVERVIEW.md) — MLS vs DM, Kind 444 path
- [`docs/shell/LAYOUT.md`](../shell/LAYOUT.md) — dashboard tab components
- [`docs/mls/VIRTUAL_CHANNEL_ROUTING_ADR.md`](../mls/VIRTUAL_CHANNEL_ROUTING_ADR.md) — virtual buckets including polls
