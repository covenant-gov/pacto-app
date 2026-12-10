import {
  parseWalletPeerInfoDecline,
  parseWalletPeerInfoGrant,
  parseWalletPeerInfoRemind,
  parseWalletPeerInfoRequest,
  parseWalletTxAnnouncement,
  parseWalletTxRequest,
  parseWalletTxRequestCancel,
} from './dm-messages';

/** One hour. A remind resets this from the later of the last request and the last remind. */
export const WALLET_PEER_INFO_REMIND_COOLDOWN_MS = 60 * 60 * 1000;

export type WalletRequestMessage = {
  id?: string;
  at?: number;
  mine?: boolean;
  content?: string | null;
};

export type PeerInfoSide = 'out' | 'in';

export type PeerInfoGroupStatus = 'pending' | 'accepted' | 'declined';

export type PeerInfoGroup = {
  anchorId: string;
  count: number;
  firstAt: number;
  lastAt: number;
  /** Newest first. */
  sentAt: number[];
  requestIds: string[];
  messageIds: string[];
  newestRequestId: string;
  status: PeerInfoGroupStatus;
};

export type PeerInfoGroupOptions = {
  muted?: boolean;
  acceptedMessageIds?: readonly string[];
  declinedMessageIds?: readonly string[];
};

type RequestRow = {
  id: string;
  at: number;
  requestId: string;
};

type Resolution = {
  at: number;
  requestId: string;
  kind: 'grant' | 'decline';
};

function atMs(at: number | undefined): number {
  return typeof at === 'number' && Number.isFinite(at) ? at : 0;
}

function requestsOnSide(messages: readonly WalletRequestMessage[], side: PeerInfoSide): RequestRow[] {
  const wantMine = side === 'out';
  const rows: RequestRow[] = [];
  for (const msg of messages) {
    if (!!msg.mine !== wantMine) continue;
    const parsed = parseWalletPeerInfoRequest(msg.content ?? '');
    if (!parsed) continue;
    const id = msg.id?.trim();
    if (!id) continue;
    rows.push({ id, at: atMs(msg.at), requestId: parsed.request_id });
  }
  rows.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  return rows;
}

function resolutionsFor(
  messages: readonly WalletRequestMessage[],
  requests: readonly RequestRow[],
  options: PeerInfoGroupOptions,
): Resolution[] {
  const ids = new Set(requests.map((row) => row.requestId));
  const accepted = new Set(options.acceptedMessageIds ?? []);
  const declined = new Set(options.declinedMessageIds ?? []);
  const out: Resolution[] = [];
  for (const row of requests) {
    if (accepted.has(row.id)) out.push({ at: row.at, requestId: row.requestId, kind: 'grant' });
    if (declined.has(row.id)) out.push({ at: row.at, requestId: row.requestId, kind: 'decline' });
  }
  for (const msg of messages) {
    const grant = parseWalletPeerInfoGrant(msg.content ?? '');
    if (grant && ids.has(grant.request_id)) {
      out.push({ at: atMs(msg.at), requestId: grant.request_id, kind: 'grant' });
    }
    const decline = parseWalletPeerInfoDecline(msg.content ?? '');
    if (decline && ids.has(decline.request_id)) {
      out.push({ at: atMs(msg.at), requestId: decline.request_id, kind: 'decline' });
    }
  }
  return out;
}

function toGroup(rows: readonly RequestRow[], status: PeerInfoGroupStatus): PeerInfoGroup {
  const ordered = [...rows].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  const newest = ordered[ordered.length - 1];
  const sentAt = [...ordered].map((row) => row.at).reverse();
  return {
    anchorId: newest.id,
    count: ordered.length,
    firstAt: ordered[0].at,
    lastAt: newest.at,
    sentAt,
    requestIds: ordered.map((row) => row.requestId),
    messageIds: ordered.map((row) => row.id),
    newestRequestId: newest.requestId,
    status,
  };
}

/**
 * One wallet-info card for this direction.
 * An open group is every request newer than the latest matching grant or decline.
 * When nothing is open, the newest resolved batch stays as one accepted or declined card.
 * Inbound prompts are hidden when `muted` is set.
 */
export function peerInfoGroup(
  messages: readonly WalletRequestMessage[],
  side: PeerInfoSide,
  options: PeerInfoGroupOptions = {},
): PeerInfoGroup | null {
  if (side === 'in' && options.muted) return null;
  const requests = requestsOnSide(messages, side);
  if (requests.length === 0) return null;
  const resolutions = resolutionsFor(messages, requests, options);
  if (resolutions.length === 0) return toGroup(requests, 'pending');

  const resolvedIds = new Set(resolutions.map((item) => item.requestId));
  const cutoff = Math.max(...resolutions.map((item) => item.at));
  const open = requests.filter((row) => !resolvedIds.has(row.requestId) && row.at > cutoff);
  if (open.length > 0) return toGroup(open, 'pending');

  const previous = resolutions
    .map((item) => item.at)
    .filter((at) => at < cutoff);
  const prevCutoff = previous.length > 0 ? Math.max(...previous) : Number.NEGATIVE_INFINITY;
  const batch = requests.filter((row) => row.at > prevCutoff && row.at <= cutoff);
  const shown = batch.length > 0 ? batch : requests;
  const accepted = resolutions.some(
    (item) => item.kind === 'grant' && shown.some((row) => row.requestId === item.requestId),
  );
  return toGroup(shown, accepted ? 'accepted' : 'declined');
}

export function outboundPeerInfoPending(
  messages: readonly WalletRequestMessage[],
  options: PeerInfoGroupOptions = {},
): PeerInfoGroup | null {
  const group = peerInfoGroup(messages, 'out', options);
  return group?.status === 'pending' ? group : null;
}

export function peerInfoRemindLastAt(
  messages: readonly WalletRequestMessage[],
  group: PeerInfoGroup,
): number {
  const ids = new Set(group.requestIds);
  let last = group.lastAt;
  for (const msg of messages) {
    const remind = parseWalletPeerInfoRemind(msg.content ?? '');
    if (!remind || !ids.has(remind.request_id)) continue;
    last = Math.max(last, atMs(msg.at));
  }
  return last;
}

export function peerInfoRemindRemainingMs(
  messages: readonly WalletRequestMessage[],
  group: PeerInfoGroup,
  now: number,
  cooldownMs = WALLET_PEER_INFO_REMIND_COOLDOWN_MS,
): number {
  if (group.status !== 'pending') return 0;
  return Math.max(0, peerInfoRemindLastAt(messages, group) + cooldownMs - now);
}

export function canRemindPeerInfo(
  messages: readonly WalletRequestMessage[],
  group: PeerInfoGroup,
  now: number,
): boolean {
  return group.status === 'pending' && peerInfoRemindRemainingMs(messages, group, now) === 0;
}

export type PendingPaymentRequest = {
  messageId: string;
  requestId: string;
  amount: string;
  asset: string;
  network: string;
  at: number;
};

export function cancelledPaymentRequestIds(messages: readonly WalletRequestMessage[]): Set<string> {
  const ids = new Set<string>();
  for (const msg of messages) {
    const cancel = parseWalletTxRequestCancel(msg.content ?? '');
    if (cancel) ids.add(cancel.request_id);
  }
  return ids;
}

export function isPaymentRequestCancelled(
  messages: readonly WalletRequestMessage[],
  requestId: string,
): boolean {
  return cancelledPaymentRequestIds(messages).has(requestId);
}

/** Sender's still-open payment requests, newest first. Not part of the info group. */
export function pendingOutboundPayments(
  messages: readonly WalletRequestMessage[],
): PendingPaymentRequest[] {
  const cancelled = cancelledPaymentRequestIds(messages);
  const fulfilled = new Set<string>();
  for (const msg of messages) {
    const ann = parseWalletTxAnnouncement(msg.content ?? '');
    if (ann?.request_id) fulfilled.add(ann.request_id);
  }
  const rows: PendingPaymentRequest[] = [];
  for (const msg of messages) {
    if (!msg.mine) continue;
    const parsed = parseWalletTxRequest(msg.content ?? '');
    if (!parsed) continue;
    if (cancelled.has(parsed.request_id) || fulfilled.has(parsed.request_id)) continue;
    const id = msg.id?.trim();
    if (!id) continue;
    rows.push({
      messageId: id,
      requestId: parsed.request_id,
      amount: parsed.amount,
      asset: parsed.asset,
      network: parsed.network,
      at: atMs(msg.at),
    });
  }
  rows.sort((a, b) => b.at - a.at);
  return rows;
}
