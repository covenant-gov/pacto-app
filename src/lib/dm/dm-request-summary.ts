import { parseRequestTrustTier, type RequestTrustTier } from './request-trust';

export type DmRequestSummary = {
  invites: number;
  known: number;
  unknown: number;
  spam: number;
  mutedBadge: number;
};

export type RequestTierBuckets<T extends { npub: string }> = {
  known: T[];
  unknown: T[];
  spam: T[];
};

export function requestTierOf(
  npub: string,
  meta: Record<string, { tier?: string } | undefined>,
): RequestTrustTier {
  return parseRequestTrustTier(meta[npub]?.tier);
}

export function partitionRequestsByTier<T extends { npub: string }>(
  requests: readonly T[],
  meta: Record<string, { tier?: string } | undefined>,
): RequestTierBuckets<T> {
  const known: T[] = [];
  const unknown: T[] = [];
  const spam: T[] = [];
  for (const row of requests) {
    const tier = requestTierOf(row.npub, meta);
    if (tier === 'known') known.push(row);
    else if (tier === 'spam') spam.push(row);
    else unknown.push(row);
  }
  return { known, unknown, spam };
}

export function dmRequestSummary(
  inviteCount: number,
  requests: readonly { npub: string }[],
  meta: Record<string, { tier?: string } | undefined>,
): DmRequestSummary {
  const buckets = partitionRequestsByTier(requests, meta);
  const known = buckets.known.length;
  return {
    invites: inviteCount,
    known,
    unknown: buckets.unknown.length,
    spam: buckets.spam.length,
    mutedBadge: inviteCount + known,
  };
}
