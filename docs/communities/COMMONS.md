# Commons — public discovery

**Commons** is the leftmost top-nav mode (**Commons | DMs | Squads**). Opening Commons lands on a **featured mosaic explorer** that routes into areas: **Broadcasts**, **Events**, **Map**, and **Newcomers**. **Broadcasts** is the **Live Square** discovery feed (time-bounded public posts from users and from **squads with Commons on**, filterable by hashtags and optional coarse **regions**). **Events** lists optional public **NIP-52** calendar copies of squad events (Join inbox–signed; street address redacted). **Map** is an offline regional basemap with opt-in activity circles. **Newcomers** is a skippable topic picker plus a first-event RSVP path for accounts with no squads, no DMs, and no prior broadcast.

Broadcasts are **public Nostr events** — not MLS, not Gift Wrap. Anyone on the Commons relay set can read tag text and messages. The **squad itself stays private** (encrypted MLS); the broadcast is only a discovery mirror. Squad identity on cards uses the stable **announcements MLS `groupId`** ([`DESIGN.md`](./DESIGN.md)).

Wire/storage may still use `visibility: 'public' | 'private'` for Commons eligibility; user-facing copy is **Commons on / Commons off**.

---

## Product rules

| Rule | Behavior |
|------|----------|
| **Commons off** (default) | No Commons broadcasts; squad remains invite-only MLS. |
| **Tags** | Commons tags are only user-created Nostr `t` hashtags. This supersedes the curated featured-topics list from #628. |
| **Commons on** | Squad may publish a public discovery card. **1–5 tags** are required **while broadcasting**; a later broadcast may use different tags. Create-with-Commons-on auto-publishes a **72 h** `#new` broadcast (needs 1–5 tags at create). Re-broadcast from settings / modal (24 / 48 / 72 h) without `#new`. |
| **User visibility** | No separate setting — **broadcasting is the public signal**. A user is discoverable only while they have an active broadcast. |
| **New vs active (implicit)** | A user's audience is derived, never chosen. The **first user broadcast ever** is shown as **new user** and carries the reserved **`#new`** tag; every later broadcast is **active user** with no `#new`. Tracked coarsely per npub (cancelling the first broadcast does not reset it). Newly created squads with Commons on always broadcast `#new` at create. The reserved `#new` tag cannot be self-selected. |
| **Slots / cooldown** | One personal slot (`user`) per account. Each squad has a **general** slot plus named slots, **at most 3** (`COMMONS_MAX_SQUAD_SLOTS`). The reserved second product slot is **`recruiting`** (role/need cards alongside general). Publishing into an occupied slot is an **in-place edit** (same `d`, expiry unchanged). |
| **Presence** | Inferred only from broadcasts the person chose to publish — no online/typing signals. Sub-hour remaining times may be lightly jittered in the UI. |
| **Cancel** | A **Join inbox holder** can retract an active squad broadcast (signed by the inbox identity). Publishes one kind **5** with `e` (kind 1 id) + `a` (30790 coordinate) + `k` 1 and 30790. Local state marks the slot cancelled immediately and lifts the cooldown. Relays and other apps may ignore NIP-09. Legacy 30078 keeps a same-`d` tombstone for one release. |
| **Feed** | Active broadcasts only; relay lookback **720 h** (longest TTL). Arrives **live** over a Commons-relay subscription (`commons_broadcasts_changed`); a **60 s** poll is the fallback while Commons is open. |
| **Squad broadcast roles** | Only **Join inbox holders** with a local secret may publish/cancel. Holder list is Settings + MLS meta; SquadAdmin will gate who may be holders later ([`JOIN_INBOX.md`](./JOIN_INBOX.md)). |

---

## User flows

### Explorer home

1. Open **Commons** (⌘3) → **featured mosaic** (not the Broadcasts feed).
2. Mosaic tiles: featured broadcast (followed tags / my region, else newest), events (followed tags first), map preview, newcomers (next online and in-region events), squads recruiting (followed tags or region first, else any live squad card). Empty tiles stay honest (no fake activity).
3. The tag bar under the header lists followed tags, then heating up, then tags on live broadcasts. A pill opens Broadcasts filtered by that tag. With no visible tags, a dashed placeholder opens the personal broadcast composer on the tag field. Tile clicks open the matching area. Breadcrumb **Commons › Area**; first crumb returns to the explorer. Re-selecting the Commons top-nav tab resets to the explorer.
4. **Events** opens the city/online public calendar. **Newcomers** opens the first-event path. **Map** opens the regional map (world → country → subdivision → metro).

### Newcomers

Shown only after the DM list and squad catalog have loaded, and only when the account has **no squads**, **no DM chats**, and has **never** published a user broadcast. The explorer shows an inline topic picker plus an optional local region. The topic list is empty until #692 removes the picker.

- **Follow topics** writes private kind **10015** follows (`setCommonsTagFollowed`) and, when set, `commonsMyRegion` locally. It does not call region-follow, publish a broadcast, or publish a NIP-52 event.
- **Just browse** dismisses the picker and leaves the explorer on whatever is already public. Dismissal is npub-scoped (`pacto_commons_newcomer_picker_v1`) and is not cleared on logout.
- The Newcomers area lists the next **online** public event and, when a region is set, the next **in-person** event in that region, with the same RSVP actions as the Events area. **New here** opens Live Square filtered to new users. Empty relays show honest empty copy. Opening the area publishes nothing.

### Map (regional)

1. Open **Map** from the mosaic.
2. **World view:** Natural Earth land/countries (bundled TopoJSON; no tile API). Soft circles only for catalog regions with ≥1 opted-in broadcast or public squad (`region_code`). Position and geographic radius come from the catalog (`center` / `radiusKm`); visual weight scales with `log(1 + count)`. Counts roll up ancestors because events carry every ancestor `#l` tag. When the world view has no circles, the canvas shows an empty CTA that opens the personal broadcast composer (publish or edit, including setting a region); pins remain broadcasts + Commons-on squads with a region — public events never pin the map.
3. **Zoom:** click a circle (or the accessible region list) to drill country → subdivision → metro. Breadcrumb + Escape go up. Zoomed view fits the catalog circle, highlights the parent country outline when available, and shows a side list of matching broadcasts and public squads.
4. Circles are never derived from members or device location. No per-person markers.
5. **Follow** on a zoomed region (optional until date). Followed cities are a private NIP-51 list — not Settings “my region”. Explorer shows a **Following** strip that opens Map at that code.

### Follow city / region

Distinct from Settings → Commons **home region** (`pacto_commons_my_region_v1_<npub>`, local only). Followed codes sync across devices.

1. Zoom the map (or manage the list in Settings → Commons) → **Follow**. Optional **Until** auto-unfollows after that civil date.
2. Kind **30000** addressable list, `d = pacto_followed_regions`. Public tags are **only** that `d`. Private NIP-44 `.content` is `[["l","<code>","pacto.region"], …]` with an optional 4th unix until.
3. Active followed codes fan out `commons_fetch_broadcasts_by_region` (`#l`). Parent follows match metro events because those events carry ancestor labels. Featured mosaic treats followed regions like home region.
4. Public calendar events for followed cities wait on the Events subscribe hook (same `#l` filters on 31922/31923).

### Broadcasts (Live Square)

1. Open **Broadcasts** from the mosaic (or Settings bundle / topic chip).
2. **Layout:** left rail (**Your broadcast** + **Heating up** trending tags from local SQLite) and main column (**Here now** status rings + **All / New here / Squads** filters + card list).
3. **Here now** shows distinct live authors (active, non-cancelled broadcasts only). Remaining TTL drives the ring. When fewer than **4** distinct people are live, the row pads with other still-active broadcasts (newest first). Public calendar events are **never** padded into Here now.
4. Heating-up chips and the explorer tag bar apply tag filters as removable chips (AND). Bundles use OR. Region filters stay.
5. Cards show name, tags, message, time until expiry. Recruiting slots label as **Recruiting**.
6. **Message** (user) → opens DM with that npub (block list honored).
7. **Request to join** (squad, any slot) → structured DM to the **Join inbox** npub (24 h rate limit; see [`JOIN_INBOX.md`](./JOIN_INBOX.md)).

### Publish — squad

Squad discovery cards are **authored by the Join inbox identity** (same UX as messaging a user from their card: DM the author). Only holders with a local secret can publish.

- **Create with Commons on** → automatic **72 h `#new`** broadcast on the **general** slot (**1–5** tags from create form + reserved `#new`), signed by the Join inbox after `initJoinInbox`.
- **`#settings` → About → Commons on → broadcast** → modal with **General** and **Recruiting** tabs. Each slot is independent (create / edit / cancel). Recruiting uses needed skills/topics tags + message + optional region. Public-post warning on publish/edit/cancel.
- Cooldown copy when that slot is still active.

### Publish — user

- **Commons → + Broadcast** (personal panel) → broadcast modal (tags, duration, message, optional region). No audience choice. `CommonsTagPicker` suggests followed tags, then local trending; typing a valid unused slug adds it. Reserved `#new` is rejected. Region prefills from Settings → Commons (local only) and can be cleared per broadcast.
- No visibility toggle: broadcasting makes the user discoverable for the broadcast's TTL.
- The **first broadcast ever** is auto-classified as a new user and tagged `#new`; later broadcasts are active users.

---

## Wire format

Every broadcast is **two public events**, written to **`trusted ∪ public`**. New writes never use kind **30078**.

Shared NIP-32 labels on every Commons event: `["L","pacto.commons"]`, `["l","broadcast","pacto.commons"]`. Queries use `#L = ["pacto.commons"]`.

Optional **region** (opt-in, default off) adds a second namespace on **kind 1 and 30790 only** — never kind 0, never MLS, never `g` geohash, never a region `t` tag:

```
["L", "pacto.region"]
["l", "us", "pacto.region"]
["l", "us-ca", "pacto.region"]
["l", "us-ca-bayarea", "pacto.region"]
```

Codes come from the curated catalog [`src/lib/commons/regions.json`](../../src/lib/commons/regions.json) (`{cc}`, `{cc}-{iso3166-2}`, `{cc}-{iso}-{metro}` or `{cc}-{slug}`). Ancestry is always country → subdivision (when catalogued) → leaf so a `#l=us-ca` query also matches Bay Area events. Unknown labels are dropped on ingest; the broadcast stays. Kind 5 cancel stays Commons-labels only. The app does **not** use the Geolocation API or IP lookup. The regional map uses catalog centroids and fixed radii only — never member locations.

### (A) kind 1 note

Human-readable. Other Nostr apps render this as a normal note.

| Part | Value |
|------|--------|
| `content` | `{subject}\n\n{message}\n\n#tag1 #tag2` (author `t` tags only; never `#new`) |
| tags | `subject`, `t`, NIP-40 `expiration`, `L`/`l` (Commons; plus `pacto.region` ancestry when set), `a` = `30790:<pubkey>:<d>` (no relay hint), `client=pacto` |
| signer | user key (personal) or Join inbox key (squad) |

### (B) kind 30790 structured copy

Addressable (NIP-01: latest event per kind + pubkey + `d`). Pacto prefers this when present.

| Part | Value |
|------|--------|
| `d` | personal: `pacto-commons/user`. Squad general: `pacto-commons/squad/<groupId>`. Named: `pacto-commons/squad/<groupId>/<slot>` (`[a-z0-9_]{1,16}`) |
| tags | `d`, `expiration`, `L`/`l` (Commons; plus `pacto.region` ancestry when set), `t` (author tags **plus** `new` when the app applies it), `e` = kind 1 id, `client=pacto` |
| `content` | JSON schema `pacto.commons.broadcast.v2` (snake_case): `subject`, `message`, `tags`, `audience`, `duration_hours`, `expires_at`, `slot`, optional `region` (leaf code), `squad` `{id, name, kind, icon_url}`. NIP-32 tags are canonical; omit `region` when unset. |

Build order: sign (A) first (id is needed for `e`; the `a` coordinate is deterministic), then (B), then publish both.

### Visibility

Pacto shows **Pacto broadcasts** — events carrying the `pacto.commons` label. It does **not** ingest unlabeled notes or other clients' hashtag posts. Other clients see Pacto broadcasts as ordinary kind 1 notes.

### Addressable semantics (NIP-01)

Kind **30790** is in the 30000–39999 addressable range. Relays keep the **latest** event per `(kind, pubkey, d)`. A new publish into the same slot **replaces** the structured copy. Kind 1 notes are regular events; edit NIP-09-deletes the old note.

Expired events are **hidden in Pacto**, not erased from relays. NIP-40 `expiration` is the relay-side hint; NIP-09 is best-effort.

### JSON payload (examples)

**Squad broadcast:**

```json
{
  "schema": "pacto.commons.broadcast.v2",
  "subject": "squad",
  "message": "Open cohort for on-chain gov experiments.",
  "duration_hours": 24,
  "expires_at": 1740000000,
  "tags": ["neo", "coordination"],
  "slot": "general",
  "squad": {
    "id": "<announcements_mls_group_id>",
    "name": "Neo Builders",
    "kind": "squad",
    "icon_url": "https://…"
  }
}
```

Discovery tiles keep `squadIconUrl` from **publish time**. Changing the squad PFP later does not rewrite existing Commons events; a new broadcast snapshots the current URL. On first squad broadcast, and when name/icon change, the inbox key also publishes a **kind 0** profile (`name`, `display_name`, `picture` if https, `about`).

**User broadcast:**

```json
{
  "schema": "pacto.commons.broadcast.v2",
  "subject": "user",
  "message": "Building wallet tooling; happy to DM.",
  "duration_hours": 48,
  "expires_at": 1740086400,
  "tags": ["neo"],
  "slot": "user",
  "audience": "active_user"
}
```

`audience` is `new_user` \| `active_user` for user subjects only.

### Validation (publisher + consumer)

| Rule | Detail |
|------|--------|
| Tags | 1–5 author tags. `normalizeCommonsTag`: trim, strip leading `#`, Unicode NFKC + lowercase, 1–32 scalars, letters/digits/`_` only, reject mixed letter scripts. No tag registry. |
| TTL | `durationHours ∈ {24, 48, 72, 168, 336, 720}` (168 = 7 d, 336 = 14 d, 720 = 30 d) |
| Expiry | `expiresAt ≈ created_at + durationHours × 3600` (±60 s); reject `expires_at > created_at + 720 h` |
| Squad id | Must match `d` grammar and payload; stable announcements group id |
| Expired | Dropped from feed and pruned from local cache even if a relay still returns the event |
| Fallback | Kind 1 is rendered only when no structured copy for that `a` was fetched |

### Fetch

Lookback `COMMONS_FETCH_LOOKBACK_SECS` = 720 h. Queries on the Commons relay set:

1. `{kinds:[30790], "#L":["pacto.commons"]}` — preferred
2. `{kinds:[1], "#L":["pacto.commons"]}` — fallback
3. `{kinds:[5], "#L":["pacto.commons"]}` — hide `e`/`a` when pubkey matches
4. Legacy `{kinds:[30078], "#d":["pacto_commons_broadcast"]}` — **read-only, one release** (`// REMOVE-AFTER-NEXT-RELEASE`); dual-read `expiration` else `exp`
5. On tag-chip / bundle focus: same `#L` filters **plus** `#t` (`commons_fetch_broadcasts_by_tags`) so a rare tag is findable from another client. Client-side AND/OR in `commons-feed.ts` still applies.
6. On region filter: same `#L` filters **plus** `#l` (`commons_fetch_broadcasts_by_region`). Parent codes match metro events because those events also carry ancestor `l` tags. `commons-feed.ts` still filters by ancestry when a relay ignores `#l`. Followed cities use the same `#l` fetch, fan-out per active code.

Dedupe `(pubkey, d)` newest wins; readers keep at most 3 squad slots / 1 user slot.

Local **trending** (not DVM): SQLite `(tag, pubkey)` window of 7 days, ≥ 3 distinct pubkeys, cap 10, LRU 500 tags. Hidden JSON slugs and reserved `#new` are excluded.

NIP-51 **private** lists (NIP-44 to self; no plaintext `t` on the event): kind **10015** follow, **10000** mute, **30015** bundles (`d` + public `title`). Loaded on unlock and cached in SQLite.

### Join request (not Commons feed)

Squad cards send a **NIP-17 DM to the Join inbox** (`pacto.squad.join_inbox_dm.v1`). Holders unwrap with the Join inbox key and fan out into MLS `#join-requests` — see [`JOIN_INBOX.md`](./JOIN_INBOX.md). Client-side rate limit: 24 h per squad target.

### Public events (NIP-52)

Optional **Make public** on a single squad event (not weekly series) publishes a real calendar event on `trusted_relays::commons_relays()`, signed by the **Join inbox** (same identity as squad broadcasts / kind 0). MLS kind **30078** stays the member source of truth.

| Concern | Behavior |
|---------|----------|
| **Kinds** | Timed `31923`, all-day `31922` |
| **Addressable `d`** | `pacto-commons/event/{announcementsGroupId}/{eventId}` — edit/cancel republish the same coordinate |
| **Labels** | `["L","pacto.commons"]` + `["l","event","pacto.commons"]`; optional region ancestry (`attach_region_labels`). **No** `g` geohash, **no** region `t`, **no** member `p` tags |
| **Address** | Offline public copy never carries MLS street `location` — content/summary use “Address shared after approval”. Online may include the meeting link |
| **Gate** | Squad **Commons on** + Join inbox holder with local secret + `createEvent`. Disabled for weekly series |
| **NIP-40** | `expiration` = event end (timed: `endUnix`; all-day: exclusive end date in event tz, else start+1d) |
| **Cancel** | Same `d` cancelled marker + kind **5** (`e` + `a` + `k`). Relays/other apps may ignore NIP-09 — UI warns permanence |
| **RSVP** | Kind **31925** (`status` accepted/declined/tentative) with `a` = public coordinate. UI shows **counts only**. Hosts ingest only RSVPs targeting **their** inbox-authored events (24 h cooldown). Offline accepted RSVP also DMs Join inbox with `type: public_event_rsvp` (see [`JOIN_INBOX.md`](./JOIN_INBOX.md)); approve sends street address via NIP-17 to the guest |
| **Events area** | `CommonsEventsArea`: All / IRL / Online, optional my-region filter, viewer TZ + event tz. Mosaic shows next 1–2 upcoming when present |

Commands: `commons_publish_public_event`, `commons_update_public_event`, `commons_cancel_public_event`, `commons_fetch_public_events`, `commons_list_cached_public_events`, RSVP publish/record/list/approve, `commons_get_public_event_for_mls`. Cache: SQLite `commons_public_events` + `commons_public_event_rsvps`. Live: `commons_events_changed`.

---

## Local persistence

| Key / table | Purpose |
|-------------|---------|
| SQLite **`squads`** | Squad catalog (`visibility`, `commonsTags`, optional `region_code`, channels, kind) — [`SQUAD_CATALOG.md`](./SQUAD_CATALOG.md) |
| `pacto_commons_broadcasted_<npub>` | Set after the first user broadcast; flags later broadcasts as active (persists across logout) |
| `pacto_commons_broadcasts_<npub>` | Own active broadcasts keyed by slot (cooldown UX) |
| `pacto_commons_my_region_v1_<npub>` | Optional personal region default (local only; not kind 0) |
| `pacto_commons_join_requests_<npub>` | Join-request rate limit |
| SQLite `commons_broadcasts` | Ingested feed cache (`kind`, `slot`, `note_event_id`, `source` = `structured` \| `note` \| `legacy`, optional `region_code`) |
| SQLite `commons_tag_trending` | Local trending `(tag, pubkey)` window |
| SQLite `commons_nip51_lists` | Cached decrypted follow / mute / bundle items, plus kind 30000 `pacto_followed_regions` |
| SQLite `commons_squad_profiles` | Hash of last published squad kind 0 |
| SQLite `commons_public_events` | Ingested public NIP-52 calendar cache |
| SQLite `commons_public_event_rsvps` | RSVP rows for owned public events + local RSVP state |

Cleared on logout via `clearAccountState`, except `pacto_commons_broadcasted_<npub>`, which persists so a returning account is not re-flagged as new.

---

## Implementation map

| Layer | Location |
|-------|----------|
| Wire + publish/fetch | `src-tauri/src/commons.rs` |
| Region catalog | `src/lib/commons/regions.json`, `src/lib/commons/regions.ts`, `src-tauri/src/commons_regions.rs` (`region_label_tags`) |
| Tauri commands | `commons_publish_broadcast`, `commons_update_broadcast`, `commons_fetch_broadcasts`, `commons_fetch_broadcasts_by_tags`, `commons_fetch_broadcasts_by_region`, `commons_trending_tags`, `commons_get_local_active`, `commons_cancel_broadcast`, `commons_lists_*`, `commons_follow_tag`, `commons_follow_region`, `commons_mute_tag`, `commons_bundle_*` |
| Frontend API | `src/lib/api/commons.ts` |
| Types | `src/lib/commons/types.ts` |
| Feed filter/sort/dedupe | `src/lib/commons/commons-feed.ts` |
| Tag normalization + reserved tags | `src/lib/commons/tags.ts` |
| First-broadcast tracking (new vs active) | `src/lib/commons/first-broadcast.ts` |
| Topic dither / icon mapping | `src/lib/commons/topic-visual.ts`, `src/lib/topics/topics.ts` (`DEFAULT_TOPIC_ICON`) |
| Squad auto-broadcast on create | `src/lib/commons/squad-create-broadcast.ts` |
| Squad re-broadcast | `src/lib/commons/squad-broadcast.ts`, `BroadcastSquadModal.svelte` |
| User broadcast | `src/lib/commons/user-broadcast.ts`, `UserCommonsBroadcastPanel.svelte`, `PersonalBroadcastModal.svelte` |
| Public events (NIP-52) | `src-tauri/src/commons_events.rs`, `src/lib/api/commons-events.ts`, `commons-events-feed.ts`, `commons-events-prefetch.ts`, `publish-public-from-squad-event.ts`, `CommonsEventsArea.svelte`, CreateEventModal Make public, EventDetail host queue |
| Explorer + areas | `CommonsView.svelte` (router), `CommonsExplorerMosaic.svelte`, `CommonsNewcomerPicker.svelte`, `CommonsNewcomersArea.svelte`, `CommonsBroadcastsArea.svelte`, `CommonsEventsArea.svelte`, `CommonsMapArea.svelte`, `CommonsComingSoonArea.svelte`; area state in `stores/commons-ui.ts` + `open-commons-area.ts`. Gate: `newcomer-gate.ts` |
| Regional map | `src/lib/commons/map/` (`basemap.ts`, `projection.ts`, `region-counts.ts`), `CommonsWorldMap.svelte`, `CommonsMapRegionList.svelte`, `CommonsFollowRegion.svelte`; deps `d3-geo`, `topojson-client`, `world-atlas` (Natural Earth 110m, bundled — no runtime tile fetch) |
| Feed UI | `CommonsBroadcastsArea.svelte`, `CommonsBroadcastCard.svelte`, `CommonsRegionPicker.svelte` |
| Featured pick | `commons-featured.ts` (followed tags + home region + followed cities, else newest) |
| Tag browse / search | `CommonsTagMenu.svelte`, `CommonsTagPicker.svelte` (searchable picker; suggestions are followed tags, then local trending) |
| Follow / mute / bundles | `src-tauri/src/commons_lists.rs`, `src/lib/api/commons-lists.ts`, `src/lib/commons/commons-lists.ts`, Settings → Commons |
| Followed regions | kind 30000 `pacto_followed_regions` (private `l` tags); `followed-regions.ts`; Map Follow + explorer strip |
| Local trending | `src-tauri/src/commons_trending.rs` |
| Personal panel | `CommonsPersonalPanel.svelte` |
| Card actions | `src/lib/commons/commons-card-actions.ts` |
| Join request (rate limit + CTA gate) | `src/lib/commons/commons-join-request.ts`; private Join inbox DM + MLS — [`JOIN_INBOX.md`](./JOIN_INBOX.md) |
| Role gate (stub) | `src/lib/commons/permissions.ts` |
| Squad create Commons UI | `SquadCommonsVisibilityFields.svelte` |

Relays: **`trusted_relays::commons_relays()`** = trusted union public (Damus, Primal, nos.lol). Success = at least one relay accepted at least one of (A)/(B). Missing half is retried at 30 s / 2 min / 10 min. No Commons traffic on MLS or DM sync paths.

---

## Privacy

- **Public by design.** Tags, message, optional region, and (for squads that broadcast) name/picture are visible on relays and in other Nostr apps. Publish dialogs always show this warning; expiry and NIP-09 only hide events in clients that honor them. Region is opt-in and never taken from GPS or IP.
- A personal broadcast is signed by the user's main key. A squad broadcast is signed by the Join inbox key.
- The kind 1 note carries no `p` tags, MLS ids, or member data.
- **Map circles** sit on curated catalog centroids with fixed catalog radii. They aggregate opted-in broadcasts / public squad regions only — never live presence or per-person markers.
- **Followed cities** are travel intent. They are never plaintext on relays (NIP-44 to self). RSVP to a public event remains public (31925) — Events UI already warns before RSVP.

---

## Basemap attribution

Regional map land and country outlines come from [Natural Earth](https://www.naturalearthdata.com/) (public domain), packaged as TopoJSON via [`world-atlas`](https://github.com/topojson/world-atlas) (ISC). Projection and path helpers: [`d3-geo`](https://github.com/d3/d3-geo) (ISC) and [`topojson-client`](https://github.com/topojson/topojson-client) (ISC). Data is imported at build time; the app does not fetch tiles or map services at runtime.

---

## Related docs

| Doc | Relevance |
|-----|-----------|
| [`DESIGN.md`](./DESIGN.md) | Squad id = announcements MLS group id |
| [`JOIN_INBOX.md`](./JOIN_INBOX.md) | Private join via Join inbox + `join_requests` virtual bucket |
| [`../nostr/ARCHITECTURE.md`](../nostr/ARCHITECTURE.md) | Nostr paths vs MLS/DM; Commons relay set |
| [`../dashboard/POLLS.md`](../dashboard/POLLS.md) | Other public Nostr kinds |
| [`../wallet/PACTO_GOV.md`](../wallet/PACTO_GOV.md) | Future Squad Admin broadcast gate |
