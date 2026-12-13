/**
 * Announcement message format for # announcements channel.
 * Messages are JSON: { type: string, payload: object }.
 * Backend and frontend parse by type and act accordingly.
 * Applies to both squads and networks (parent = squad or network).
 */

import { SQUAD_MEMBER_EVM_SHARE_TYPE } from './squad/squad-member-evm-share';
import type { SquadEventDto } from './api/squad-events';
import type { SquadDocProvider } from './api/squad-docs';
import { maskDocUrl } from './docs/mask-url';

/** Roster sync: member shared preferred EVM signer for this parent ({@link SQUAD_MEMBER_EVM_SHARE_TYPE}). */
export const ANNOUNCE_TYPE_SQUAD_MEMBER_EVM_SHARE = SQUAD_MEMBER_EVM_SHARE_TYPE;

/** Wire format: "squad_safe_updated". Payload.squad_id is the parent id (squad or network). */
export const ANNOUNCE_TYPE_SQUAD_SAFE_UPDATED = 'squad_safe_updated';
/** Alias for parent-agnostic code. Same value as ANNOUNCE_TYPE_SQUAD_SAFE_UPDATED. */
export const ANNOUNCE_TYPE_SAFE_UPDATED = ANNOUNCE_TYPE_SQUAD_SAFE_UPDATED;

/** Wire format for new Safe proposal. Payload includes parent_id, to, amount, token, proposer_npub, id. */
export const ANNOUNCE_TYPE_SAFE_PROPOSAL = 'safe_proposal';

/** New dashboard poll posted to the announcements MLS group; vote in Dashboard → Polls. */
export const ANNOUNCE_TYPE_DASHBOARD_POLL_CREATED = 'dashboard_poll_created';

/** One squad event created in #events. Opens that event's detail. */
export const ANNOUNCE_TYPE_SQUAD_EVENT_CREATED = 'squad_event_created';
/** Weekly series summary (one card for all occurrences). Opens #events filtered by series. */
export const ANNOUNCE_TYPE_SQUAD_EVENT_SERIES_CREATED = 'squad_event_series_created';
/** Doc link added to the squad `#docs` shelf. Card shows the masked URL only. */
export const ANNOUNCE_TYPE_SQUAD_DOC_ADDED = 'squad_doc_added';

/** Squad/network deployed infra sync (`squad_infra` SQLite rows). Wire: `governance_updated`. */
export const ANNOUNCE_TYPE_GOVERNANCE_UPDATED = 'governance_updated';
/** War-game deploy / retire / redeploy. Sibling of `governance_updated`; never `pacto_gov`. */
export const ANNOUNCE_TYPE_WAR_GAME_UPDATED = 'war_game_updated';
/** Squad sticker pack sync (`sticker_packs` table), mirrors `governance_updated`. Wire: `sticker_pack_updated`. */
export const ANNOUNCE_TYPE_STICKER_PACK_UPDATED = 'sticker_pack_updated';

/** Process change on #announcements. Optional snapshot is the display replica. */
export const ANNOUNCE_TYPE_GOVERNANCE_PROCESS_UPDATED = 'governance_process_updated';

export type GovernanceProcessKind =
  | 'qm_pending'
  | 'ta_proposal'
  | 'mutiny'
  | 'crew_offboard'
  | 'hats';

export type GovernanceProcessStack = 'pacto_gov' | 'pacto_gov_wargame';

export interface GovernanceProcessSnapshot {
  memberHatByAddress?: Record<string, string>;
  memberRolesByAddress?: Record<string, string>;
  wearerAddressesByHatId?: Record<string, string[]>;
  treasuryProposals?: unknown[];
  qmPending?: unknown[];
  mutiny?: unknown;
}

export interface GovernanceProcessUpdatedPayload {
  parent_id: string;
  kind: GovernanceProcessKind;
  address?: string;
  proposal_id?: string;
  tx_hash?: string;
  stack?: GovernanceProcessStack;
  round?: string;
  block_number?: string;
  snapshot?: GovernanceProcessSnapshot;
}

/** Payload for `governance_updated`. `parent_id` is the squad or network root id. */
export interface GovernanceUpdatedPayload {
  parent_id: string;
  /** `pacto_gov` | `gnosis_safe` | `bread_coop` | `sponsor` (normalized server-side where applicable). */
  provider: string;
  /** Hat tree id, sponsor clone address, Safe sentinel, etc.; required non-empty on wire. */
  canonical_ref: string;
  /** Stable squad infra row id for multi-row merge (optional on wire until all clients emit it). */
  entry_id?: string;
  /** `sepolia` | `mainnet` | `arbitrum` | `local` — defaults server-side when omitted. */
  chain?: string;
  /** Upstream pacto-gov git commit at deploy time (optional). */
  pacto_gov_revision?: string;
  /** JSON string metadata (tx hash, addresses map, etc.). */
  provider_payload?: string;
}

export type WarGameUpdatedAction = 'deploy' | 'redeploy' | 'retire';

/** Payload for `war_game_updated`. Never dual-read as `pacto_gov`. */
export interface WarGameUpdatedPayload {
  parent_id: string;
  action: WarGameUpdatedAction;
  canonical_ref: string;
  chain: string;
  entry_id: string;
  round: string;
  game_squad_id: string;
  sponsor: string;
  retired_sponsor?: string | null;
  provider_payload: string;
}
/** Payload for `sticker_pack_updated`. `squad_id` is the MLS group id of the squad's announcements chat. */
export interface StickerPackUpdatedPayload {
  squad_id: string;
  pack_id: string;
  name: string;
  entries: Array<{
    shortcode: string;
    url: string;
    key: string;
    nonce: string;
    mime: string;
    size: number;
  }>;
  /** Unix milliseconds; last-write-wins comparison against the stored row is strict `>`. */
  updated_at: number;
  deleted: boolean;
}
/** Payload for safe_updated announce. squad_id in JSON is the parent id (squad or network). */
export interface SquadSafeUpdatedPayload {
  squad_id: string;
  safe_address: string;
  /** `sepolia` | `mainnet` | `arbitrum` | `local` (normalized server-side). */
  chain?: string;
  label?: string;
  /** Stable row id for first insert; optional. */
  entry_id?: string;
  /** Set when the Safe was created via factory deploy; `0x` + 64 hex. */
  tx_hash?: string;
  /**
   * Optional absolute URL to the deployment transaction on a block explorer.
   * Clients may omit this and derive a link from `chain` + `tx_hash`.
   */
  explorer_tx_url?: string;
}
/** Alias for parent-agnostic code. Same shape as SquadSafeUpdatedPayload. */
export type SafeUpdatedPayload = SquadSafeUpdatedPayload;

/**
 * Proposal payload: single transfer (to, amount, token). Broadcast to # announcements so all members see it.
 * parent_id = squad or network id (resolves Safe and channel). proposer_npub = creator's npub.
 */
export interface SafeProposalPayload {
  id: string;
  parent_id: string;
  to: string;
  amount: string;
  /** "ETH" or token contract address */
  token: string;
  proposer_npub: string;
  /** Optional: created_at ms for ordering */
  created_at?: number;
}

/** Payload for squad_member_evm_share v2 (EIP-712 bind cert). */
export interface SquadMemberEvmSharePayload {
  parent_id: string;
  member_npub: string;
  evm_address: string;
  issued_at: number;
  signature: string;
}

/** Payload for dashboard_poll_created (matches MLS rumor JSON). */
export interface DashboardPollCreatedPayload {
  parent_id: string;
  poll_id: string;
  title: string;
  description?: string;
  options: { id: string; label: string }[];
  vote_method?: 'single' | 'multi' | 'ranked';
  /** Ranked: `"all"` or top N. */
  rank_limit?: 'all' | number;
  /** Multi cap. Omit for no cap. */
  max_selections?: number;
}

export const SQUAD_EVENT_KIND_ALL_DAY = 31922;
export const SQUAD_EVENT_KIND_TIMED = 31923;

/** Timed: `start`/`end` are unix seconds. All-day: `YYYY-MM-DD` (end exclusive). Never carries a place. */
export interface SquadEventCreatedPayload {
  id: string;
  parent_id: string;
  series_id: string | null;
  kind: typeof SQUAD_EVENT_KIND_ALL_DAY | typeof SQUAD_EVENT_KIND_TIMED;
  title: string;
  start: number | string;
  end: number | string | null;
  start_tzid: string;
  channel_id: string | null;
}

/** Weekly series summary; `first_start` follows the same timed/all-day rule as `start`. */
export interface SquadEventSeriesCreatedPayload {
  series_id: string;
  parent_id: string;
  kind: typeof SQUAD_EVENT_KIND_ALL_DAY | typeof SQUAD_EVENT_KIND_TIMED;
  title: string;
  first_start: number | string;
  start_tzid: string;
  count: number;
  channel_id: string | null;
}

/** Never carries the raw URL, its fragment, a secret query value, or the note. */
export interface SquadDocAddedPayload {
  id: string;
  parent_id: string;
  title: string;
  provider: SquadDocProvider;
  channel_id: string | null;
  /** Masked URL (`maskDocUrl`). */
  display_url: string;
}

export type AnnouncePayload =
  | SquadSafeUpdatedPayload
  | SafeProposalPayload
  | SquadMemberEvmSharePayload
  | DashboardPollCreatedPayload
  | GovernanceUpdatedPayload
  | WarGameUpdatedPayload
  | GovernanceProcessUpdatedPayload
  | StickerPackUpdatedPayload
  | SquadEventCreatedPayload
  | SquadEventSeriesCreatedPayload
  | SquadDocAddedPayload;

/** Discriminated union of all announcement message types. */
export type AnnounceMessage =
  | { type: typeof ANNOUNCE_TYPE_SQUAD_SAFE_UPDATED; payload: SquadSafeUpdatedPayload }
  | { type: typeof ANNOUNCE_TYPE_SAFE_PROPOSAL; payload: SafeProposalPayload }
  | { type: typeof ANNOUNCE_TYPE_SQUAD_MEMBER_EVM_SHARE; payload: SquadMemberEvmSharePayload }
  | { type: typeof ANNOUNCE_TYPE_DASHBOARD_POLL_CREATED; payload: DashboardPollCreatedPayload }
  | { type: typeof ANNOUNCE_TYPE_GOVERNANCE_UPDATED; payload: GovernanceUpdatedPayload }
  | { type: typeof ANNOUNCE_TYPE_WAR_GAME_UPDATED; payload: WarGameUpdatedPayload }
  | { type: typeof ANNOUNCE_TYPE_GOVERNANCE_PROCESS_UPDATED; payload: GovernanceProcessUpdatedPayload }
  | { type: typeof ANNOUNCE_TYPE_STICKER_PACK_UPDATED; payload: StickerPackUpdatedPayload }
  | { type: typeof ANNOUNCE_TYPE_SQUAD_EVENT_CREATED; payload: SquadEventCreatedPayload }
  | { type: typeof ANNOUNCE_TYPE_SQUAD_EVENT_SERIES_CREATED; payload: SquadEventSeriesCreatedPayload }
  | { type: typeof ANNOUNCE_TYPE_SQUAD_DOC_ADDED; payload: SquadDocAddedPayload };

export function isSponsorGovernanceProvider(provider: string): boolean {
  return provider.trim().toLowerCase() === 'sponsor';
}

export function isPactoGovGovernanceProvider(provider: string): boolean {
  return provider.trim().toLowerCase() === 'pacto_gov';
}

/** Squad-wide governance deploys surfaced in #announcements (not inbox). */
export function isAnnouncementsGovernanceProvider(provider: string): boolean {
  const p = provider.trim().toLowerCase();
  return p === 'sponsor' || p === 'pacto_gov';
}

export function isSponsorGovernanceAnnounce(msg: AnnounceMessage): boolean {
  return (
    msg.type === ANNOUNCE_TYPE_GOVERNANCE_UPDATED &&
    isSponsorGovernanceProvider(msg.payload.provider)
  );
}

export function isPactoGovGovernanceAnnounce(msg: AnnounceMessage): boolean {
  return (
    msg.type === ANNOUNCE_TYPE_GOVERNANCE_UPDATED &&
    isPactoGovGovernanceProvider(msg.payload.provider)
  );
}

export function isAnnouncementsGovernanceAnnounce(msg: AnnounceMessage): boolean {
  if (msg.type === ANNOUNCE_TYPE_WAR_GAME_UPDATED) return true;
  return (
    msg.type === ANNOUNCE_TYPE_GOVERNANCE_UPDATED &&
    isAnnouncementsGovernanceProvider(msg.payload.provider)
  );
}

export function isWarGameUpdatedAnnounce(msg: AnnounceMessage): boolean {
  return msg.type === ANNOUNCE_TYPE_WAR_GAME_UPDATED;
}

function isSquadSafeUpdatedPayload(p: unknown): p is SquadSafeUpdatedPayload {
  return (
    p != null &&
    typeof p === 'object' &&
    typeof (p as SquadSafeUpdatedPayload).squad_id === 'string' &&
    typeof (p as SquadSafeUpdatedPayload).safe_address === 'string'
  );
}

function isSafeProposalPayload(p: unknown): p is SafeProposalPayload {
  if (!p || typeof p !== 'object') return false;
  const q = p as Record<string, unknown>;
  return (
    typeof q.id === 'string' &&
    typeof q.parent_id === 'string' &&
    typeof q.to === 'string' &&
    typeof q.amount === 'string' &&
    typeof q.token === 'string' &&
    typeof q.proposer_npub === 'string'
  );
}

function isSquadMemberEvmSharePayload(p: unknown): p is SquadMemberEvmSharePayload {
  if (!p || typeof p !== 'object') return false;
  const q = p as Record<string, unknown>;
  const issued =
    typeof q.issued_at === 'number'
      ? q.issued_at
      : typeof q.issued_at === 'string'
        ? Number.parseInt(q.issued_at, 10)
        : NaN;
  return (
    typeof q.parent_id === 'string' &&
    q.parent_id.trim().length > 0 &&
    typeof q.member_npub === 'string' &&
    q.member_npub.trim().length > 0 &&
    typeof q.evm_address === 'string' &&
    q.evm_address.trim().length > 0 &&
    Number.isFinite(issued) &&
    issued > 0 &&
    typeof q.signature === 'string' &&
    q.signature.trim().length > 0
  );
}

function isDashboardPollCreatedPayload(p: unknown): p is DashboardPollCreatedPayload {
  if (!p || typeof p !== 'object') return false;
  const q = p as Record<string, unknown>;
  if (
    typeof q.parent_id !== 'string' ||
    !q.parent_id.trim() ||
    typeof q.poll_id !== 'string' ||
    !q.poll_id.trim() ||
    typeof q.title !== 'string' ||
    !q.title.trim()
  ) {
    return false;
  }
  if (!Array.isArray(q.options) || q.options.length < 2) return false;
  for (const opt of q.options) {
    if (!opt || typeof opt !== 'object') return false;
    const o = opt as Record<string, unknown>;
    if (typeof o.id !== 'string' || typeof o.label !== 'string') return false;
    if (!o.id.trim() || !o.label.trim()) return false;
  }
  return true;
}

function isGovernanceProcessKind(v: unknown): v is GovernanceProcessKind {
  return (
    v === 'qm_pending' ||
    v === 'ta_proposal' ||
    v === 'mutiny' ||
    v === 'crew_offboard' ||
    v === 'hats'
  );
}

function isGovernanceProcessUpdatedPayload(p: unknown): p is GovernanceProcessUpdatedPayload {
  if (!p || typeof p !== 'object') return false;
  const q = p as Record<string, unknown>;
  if (typeof q.parent_id !== 'string' || !q.parent_id.trim() || !isGovernanceProcessKind(q.kind)) {
    return false;
  }
  if (q.address !== undefined && typeof q.address !== 'string') return false;
  if (q.proposal_id !== undefined && typeof q.proposal_id !== 'string') return false;
  if (q.tx_hash !== undefined && typeof q.tx_hash !== 'string') return false;
  if (q.stack !== undefined && q.stack !== 'pacto_gov' && q.stack !== 'pacto_gov_wargame') {
    return false;
  }
  if (q.round !== undefined && typeof q.round !== 'string') return false;
  if (q.block_number !== undefined && typeof q.block_number !== 'string') return false;
  if (q.snapshot !== undefined && (typeof q.snapshot !== 'object' || q.snapshot === null)) {
    return false;
  }
  return true;
}

function isWarGameUpdatedPayload(p: unknown): p is WarGameUpdatedPayload {
  if (!p || typeof p !== 'object') return false;
  const q = p as Record<string, unknown>;
  const action = q.action;
  if (action !== 'deploy' && action !== 'redeploy' && action !== 'retire') return false;
  return (
    typeof q.parent_id === 'string' &&
    q.parent_id.trim().length > 0 &&
    typeof q.canonical_ref === 'string' &&
    q.canonical_ref.trim().length > 0 &&
    typeof q.chain === 'string' &&
    q.chain.trim().length > 0 &&
    typeof q.entry_id === 'string' &&
    q.entry_id.trim().length > 0 &&
    typeof q.round === 'string' &&
    q.round.trim().length > 0 &&
    typeof q.game_squad_id === 'string' &&
    q.game_squad_id.trim().length > 0 &&
    typeof q.sponsor === 'string' &&
    q.sponsor.trim().length > 0 &&
    typeof q.provider_payload === 'string' &&
    q.provider_payload.trim().length > 0
  );
}

function isGovernanceUpdatedPayload(p: unknown): p is GovernanceUpdatedPayload {
  if (!p || typeof p !== 'object') return false;
  const q = p as Record<string, unknown>;
  return (
    typeof q.parent_id === 'string' &&
    q.parent_id.trim().length > 0 &&
    typeof q.provider === 'string' &&
    q.provider.trim().length > 0 &&
    typeof q.canonical_ref === 'string' &&
    q.canonical_ref.trim().length > 0
  );
}

function isStickerPackUpdatedPayload(p: unknown): p is StickerPackUpdatedPayload {
  if (!p || typeof p !== 'object') return false;
  const q = p as Record<string, unknown>;
  return (
    typeof q.squad_id === 'string' &&
    q.squad_id.trim().length > 0 &&
    typeof q.pack_id === 'string' &&
    q.pack_id.trim().length > 0 &&
    typeof q.name === 'string' &&
    Array.isArray(q.entries) &&
    typeof q.updated_at === 'number' &&
    typeof q.deleted === 'boolean'
  );
}

const CIVIL_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function nonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function optionalId(v: unknown): string | null | undefined {
  if (v === null || v === undefined) return null;
  return nonEmptyString(v) ? v : undefined;
}

/** Timed starts are unix seconds; all-day starts are civil dates. */
function eventStartMatchesKind(kind: number, v: unknown): v is number | string {
  if (kind === SQUAD_EVENT_KIND_TIMED) return typeof v === 'number' && Number.isFinite(v);
  return typeof v === 'string' && CIVIL_DATE_RE.test(v);
}

function isSquadEventKind(v: unknown): v is SquadEventCreatedPayload['kind'] {
  return v === SQUAD_EVENT_KIND_ALL_DAY || v === SQUAD_EVENT_KIND_TIMED;
}

/** Rebuilds the payload from known fields only, so stray place fields never reach the card. */
function sanitizeSquadEventCreatedPayload(p: unknown): SquadEventCreatedPayload | null {
  if (!p || typeof p !== 'object') return null;
  const q = p as Record<string, unknown>;
  const kind = q.kind;
  const seriesId = optionalId(q.series_id);
  const channelId = optionalId(q.channel_id);
  if (
    !isSquadEventKind(kind) ||
    !nonEmptyString(q.id) ||
    !nonEmptyString(q.parent_id) ||
    !nonEmptyString(q.title) ||
    !nonEmptyString(q.start_tzid) ||
    seriesId === undefined ||
    channelId === undefined ||
    !eventStartMatchesKind(kind, q.start)
  ) {
    return null;
  }
  const end = q.end === null || q.end === undefined ? null : q.end;
  if (end !== null && !eventStartMatchesKind(kind, end)) return null;
  return {
    id: q.id,
    parent_id: q.parent_id,
    series_id: seriesId,
    kind,
    title: q.title,
    start: q.start,
    end,
    start_tzid: q.start_tzid,
    channel_id: channelId,
  };
}

function sanitizeSquadEventSeriesCreatedPayload(p: unknown): SquadEventSeriesCreatedPayload | null {
  if (!p || typeof p !== 'object') return null;
  const q = p as Record<string, unknown>;
  const kind = q.kind;
  const channelId = optionalId(q.channel_id);
  if (
    !isSquadEventKind(kind) ||
    !nonEmptyString(q.series_id) ||
    !nonEmptyString(q.parent_id) ||
    !nonEmptyString(q.title) ||
    !nonEmptyString(q.start_tzid) ||
    channelId === undefined ||
    typeof q.count !== 'number' ||
    !Number.isInteger(q.count) ||
    q.count < 1 ||
    !eventStartMatchesKind(kind, q.first_start)
  ) {
    return null;
  }
  return {
    series_id: q.series_id,
    parent_id: q.parent_id,
    kind,
    title: q.title,
    first_start: q.first_start,
    start_tzid: q.start_tzid,
    count: q.count,
    channel_id: channelId,
  };
}

const SQUAD_DOC_PROVIDERS: readonly SquadDocProvider[] = ['cryptpad', 'google', 'zoho', 'notion', 'etherpad', 'other'];

/** Rebuilds from known fields and re-masks the URL, so a stray raw URL or note never reaches the card. */
function sanitizeSquadDocAddedPayload(p: unknown): SquadDocAddedPayload | null {
  if (!p || typeof p !== 'object') return null;
  const q = p as Record<string, unknown>;
  const channelId = optionalId(q.channel_id);
  if (
    !nonEmptyString(q.id) ||
    !nonEmptyString(q.parent_id) ||
    !nonEmptyString(q.title) ||
    !nonEmptyString(q.display_url) ||
    channelId === undefined
  ) {
    return null;
  }
  const provider = SQUAD_DOC_PROVIDERS.find((v) => v === q.provider) ?? 'other';
  return {
    id: q.id,
    parent_id: q.parent_id,
    title: q.title,
    provider,
    channel_id: channelId,
    display_url: maskDocUrl(q.display_url),
  };
}

/**
 * Parse message content as an announcement. Returns null if not valid announcement JSON or unknown type.
 */
export function parseAnnouncement(content: string): AnnounceMessage | null {
  if (!content || typeof content !== 'string') return null;
  const trimmed = content.trim();
  if (!trimmed.startsWith('{')) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || !('type' in parsed) || !('payload' in parsed)) return null;
  const type = (parsed as { type: unknown }).type;
  const payload = (parsed as { payload: unknown }).payload;
  if (type === ANNOUNCE_TYPE_SQUAD_SAFE_UPDATED && isSquadSafeUpdatedPayload(payload)) {
    return { type: ANNOUNCE_TYPE_SQUAD_SAFE_UPDATED, payload };
  }
  if (type === ANNOUNCE_TYPE_SAFE_PROPOSAL && isSafeProposalPayload(payload)) {
    return { type: ANNOUNCE_TYPE_SAFE_PROPOSAL, payload };
  }
  if (type === ANNOUNCE_TYPE_SQUAD_MEMBER_EVM_SHARE && isSquadMemberEvmSharePayload(payload)) {
    return { type: ANNOUNCE_TYPE_SQUAD_MEMBER_EVM_SHARE, payload };
  }
  if (type === ANNOUNCE_TYPE_DASHBOARD_POLL_CREATED && isDashboardPollCreatedPayload(payload)) {
    return { type: ANNOUNCE_TYPE_DASHBOARD_POLL_CREATED, payload };
  }
  if (type === ANNOUNCE_TYPE_GOVERNANCE_UPDATED && isGovernanceUpdatedPayload(payload)) {
    return { type: ANNOUNCE_TYPE_GOVERNANCE_UPDATED, payload };
  }
  if (type === ANNOUNCE_TYPE_WAR_GAME_UPDATED && isWarGameUpdatedPayload(payload)) {
    return { type: ANNOUNCE_TYPE_WAR_GAME_UPDATED, payload };
  }
  if (
    type === ANNOUNCE_TYPE_GOVERNANCE_PROCESS_UPDATED &&
    isGovernanceProcessUpdatedPayload(payload)
  ) {
    return { type: ANNOUNCE_TYPE_GOVERNANCE_PROCESS_UPDATED, payload };
  }
  if (type === ANNOUNCE_TYPE_STICKER_PACK_UPDATED && isStickerPackUpdatedPayload(payload)) {
    return { type: ANNOUNCE_TYPE_STICKER_PACK_UPDATED, payload };
  }
  if (type === ANNOUNCE_TYPE_SQUAD_EVENT_CREATED) {
    const clean = sanitizeSquadEventCreatedPayload(payload);
    return clean ? { type: ANNOUNCE_TYPE_SQUAD_EVENT_CREATED, payload: clean } : null;
  }
  if (type === ANNOUNCE_TYPE_SQUAD_EVENT_SERIES_CREATED) {
    const clean = sanitizeSquadEventSeriesCreatedPayload(payload);
    return clean ? { type: ANNOUNCE_TYPE_SQUAD_EVENT_SERIES_CREATED, payload: clean } : null;
  }
  if (type === ANNOUNCE_TYPE_SQUAD_DOC_ADDED) {
    const clean = sanitizeSquadDocAddedPayload(payload);
    return clean ? { type: ANNOUNCE_TYPE_SQUAD_DOC_ADDED, payload: clean } : null;
  }
  return null;
}

/**
 * Build content string for posting an announcement (e.g. from Set Safe flow or Create proposal).
 * Squad sponsor and Pacto Gov deploys use `announcements`; other governance automation uses `inbox`.
 */
export function buildAnnounceContent<T extends AnnounceMessage>(
  msg: T,
  options?: { virtualBucket?: 'announcements' | 'inbox' | 'polls' | 'join_requests' }
): string {
  const pacto_virtual_bucket =
    options?.virtualBucket ??
    (    msg.type === ANNOUNCE_TYPE_DASHBOARD_POLL_CREATED ||
    msg.type === ANNOUNCE_TYPE_SQUAD_MEMBER_EVM_SHARE ||
    msg.type === ANNOUNCE_TYPE_GOVERNANCE_PROCESS_UPDATED ||
    msg.type === ANNOUNCE_TYPE_STICKER_PACK_UPDATED ||
    msg.type === ANNOUNCE_TYPE_WAR_GAME_UPDATED ||
    msg.type === ANNOUNCE_TYPE_SQUAD_EVENT_CREATED ||
    msg.type === ANNOUNCE_TYPE_SQUAD_EVENT_SERIES_CREATED ||
    msg.type === ANNOUNCE_TYPE_SQUAD_DOC_ADDED
      ? 'announcements'
      : isAnnouncementsGovernanceAnnounce(msg)
        ? 'announcements'
        : 'inbox');
  return JSON.stringify({ pacto_virtual_bucket, type: msg.type, payload: msg.payload });
}

/**
 * Proposal with message metadata (id, at) for display and resolving by parent.
 */
export interface ProposalWithMeta {
  id: string;
  messageId: string;
  at: number;
  payload: SafeProposalPayload;
}

/**
 * Extract all safe_proposal announcements from a list of channel messages.
 * Use to resolve "pending proposals" for a parent's # announcements channel.
 */
export function getProposalsFromMessages(
  messages: Array<{ id: string; content: string; at: number }>,
  parentId?: string
): ProposalWithMeta[] {
  const out: ProposalWithMeta[] = [];
  for (const msg of messages) {
    const parsed = parseAnnouncement(msg.content);
    if (parsed?.type !== ANNOUNCE_TYPE_SAFE_PROPOSAL) continue;
    if (parentId != null && parsed.payload.parent_id !== parentId) continue;
    out.push({
      id: parsed.payload.id,
      messageId: msg.id,
      at: msg.at,
      payload: parsed.payload,
    });
  }
  out.sort((a, b) => a.at - b.at);
  return out;
}

type SquadEventStart = Pick<SquadEventDto, 'startUnix' | 'startDate' | 'startTzid'>;

/** Timed vs all-day start fields from a card's `start` / `first_start`. */
export function squadEventCardStart(
  kind: SquadEventCreatedPayload['kind'],
  start: number | string,
  startTzid: string
): SquadEventStart {
  return kind === SQUAD_EVENT_KIND_TIMED && typeof start === 'number'
    ? { startUnix: start, startDate: null, startTzid }
    : { startUnix: null, startDate: typeof start === 'string' ? start : null, startTzid };
}

export interface SquadEventCardView {
  title: string;
  start: SquadEventStart & Pick<SquadEventDto, 'endUnix' | 'endDate'>;
  cancelled: boolean;
  /** Replica loaded but has no row (e.g. removed by a create restriction). */
  unavailable: boolean;
}

/**
 * Single-event card as it should read now: the replica row (edits, cancel) wins over the stored create.
 * `rows === null` means not loaded or the read failed, so the stored create is shown as-is.
 */
export function squadEventCardView(
  payload: SquadEventCreatedPayload,
  rows: readonly SquadEventDto[] | null
): SquadEventCardView {
  const row = rows?.find((r) => r.id === payload.id);
  if (!row) {
    return {
      title: payload.title,
      start: {
        ...squadEventCardStart(payload.kind, payload.start, payload.start_tzid),
        endUnix: payload.kind === SQUAD_EVENT_KIND_TIMED && typeof payload.end === 'number' ? payload.end : null,
        endDate: payload.kind === SQUAD_EVENT_KIND_ALL_DAY && typeof payload.end === 'string' ? payload.end : null,
      },
      cancelled: false,
      unavailable: rows !== null,
    };
  }
  return {
    title: row.title,
    start: { startUnix: row.startUnix, startDate: row.startDate, startTzid: row.startTzid, endUnix: row.endUnix, endDate: row.endDate },
    cancelled: row.status === 'cancelled',
    unavailable: false,
  };
}

/** Series occurrences in the replica; null when not loaded. `total === 0` after a load means the series is gone. */
export function squadEventSeriesOverlay(
  seriesId: string,
  rows: readonly SquadEventDto[] | null
): { total: number; active: number } | null {
  if (rows === null) return null;
  const occurrences = rows.filter((r) => r.seriesId === seriesId);
  return { total: occurrences.length, active: occurrences.filter((r) => r.status === 'active').length };
}
