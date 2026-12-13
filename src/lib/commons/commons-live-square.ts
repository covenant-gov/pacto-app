import {
  isCommonsBroadcastActive,
  sortCommonsBroadcasts,
  type CommonsAudienceFilter,
  type CommonsSubjectFilter,
} from './commons-feed';
import type { CommonsBroadcastDto } from './types';

/** Quiet “Here now” pad threshold — distinct live authors before padding. */
export const HERE_NOW_MIN = 4;

/** Cap rings shown in the Here now row. */
export const HERE_NOW_MAX = 16;

export const COMMONS_SQUAD_SLOT_GENERAL = 'general';
export const COMMONS_SQUAD_SLOT_RECRUITING = 'recruiting';

export const COMMONS_SQUAD_MANAGED_SLOTS = [
  COMMONS_SQUAD_SLOT_GENERAL,
  COMMONS_SQUAD_SLOT_RECRUITING,
] as const;

export type CommonsSquadManagedSlot = (typeof COMMONS_SQUAD_MANAGED_SLOTS)[number];

export type CommonsLiveSquareFilter = 'all' | 'new_here' | 'squads';

export function liveSquareToFeedFilters(
  mode: CommonsLiveSquareFilter
): { subjectFilter: CommonsSubjectFilter; audienceFilter: CommonsAudienceFilter } {
  switch (mode) {
    case 'new_here':
      return { subjectFilter: 'users', audienceFilter: 'new_user' };
    case 'squads':
      return { subjectFilter: 'squads', audienceFilter: 'any' };
    default:
      return { subjectFilter: 'both', audienceFilter: 'any' };
  }
}

/** Deterministic ±2 minute jitter for sub-hour remaining display. */
export function jitterRemainingMinutes(eventId: string, remainingMins: number): number {
  if (remainingMins <= 0) return 0;
  let h = 0;
  for (let i = 0; i < eventId.length; i++) {
    h = (h * 31 + eventId.charCodeAt(i)) | 0;
  }
  const delta = (Math.abs(h) % 5) - 2;
  return Math.max(1, remainingMins + delta);
}

/** Fraction of TTL still remaining (1 = just published, 0 = expired). */
export function broadcastRingProgress(
  broadcast: Pick<CommonsBroadcastDto, 'expiresAt' | 'durationHours'>,
  nowSecs = Math.floor(Date.now() / 1000)
): number {
  const total = Math.max(1, broadcast.durationHours * 3600);
  const remaining = Math.max(0, broadcast.expiresAt - nowSecs);
  return Math.min(1, remaining / total);
}

/**
 * Here now row: distinct live authors (prefer user over squad), newest first.
 * When under HERE_NOW_MIN, pad with other still-active broadcasts (no events).
 */
export function pickHereNow(
  broadcasts: CommonsBroadcastDto[],
  options: { nowSecs?: number; min?: number; max?: number } = {}
): CommonsBroadcastDto[] {
  const nowSecs = options.nowSecs ?? Math.floor(Date.now() / 1000);
  const min = options.min ?? HERE_NOW_MIN;
  const max = options.max ?? HERE_NOW_MAX;

  const active = sortCommonsBroadcasts(
    broadcasts.filter((b) => isCommonsBroadcastActive(b, nowSecs))
  );

  const preferred = [...active].sort((a, b) => {
    if (a.subject !== b.subject) return a.subject === 'user' ? -1 : 1;
    return b.createdAt - a.createdAt;
  });

  const byAuthor = new Map<string, CommonsBroadcastDto>();
  for (const b of preferred) {
    if (!byAuthor.has(b.authorNpub)) byAuthor.set(b.authorNpub, b);
  }

  const primary = sortCommonsBroadcasts([...byAuthor.values()]);
  if (primary.length >= min) {
    return primary.slice(0, max);
  }

  const seen = new Set(primary.map((b) => b.eventId));
  const out = [...primary];
  for (const b of active) {
    if (out.length >= min) break;
    if (seen.has(b.eventId)) continue;
    seen.add(b.eventId);
    out.push(b);
  }
  return out.slice(0, max);
}
