import { regionMatchesFilter } from './regions';
import type { CommonsBroadcastDto } from './types';
import { isCommonsBroadcastActive, sortCommonsBroadcasts } from './commons-feed';

export type FeaturedBroadcastPrefs = {
  followedTags?: readonly string[];
  regionCode?: string | null;
  nowSecs?: number;
};

function matchesFollowed(
  broadcast: CommonsBroadcastDto,
  followed: ReadonlySet<string>
): boolean {
  if (followed.size === 0) return false;
  return broadcast.tags.some((tag) => followed.has(tag.toLowerCase()));
}

function matchesRegion(
  broadcast: CommonsBroadcastDto,
  regionCode: string | null | undefined
): boolean {
  const wanted = regionCode?.trim();
  if (!wanted) return false;
  return regionMatchesFilter(broadcast.regionCode, wanted);
}

/** Newest active broadcast preferring followed topics and/or my region. */
export function pickFeaturedBroadcast(
  broadcasts: readonly CommonsBroadcastDto[],
  prefs: FeaturedBroadcastPrefs = {}
): CommonsBroadcastDto | null {
  const now = prefs.nowSecs ?? Math.floor(Date.now() / 1000);
  const active = sortCommonsBroadcasts(
    broadcasts.filter((b) => isCommonsBroadcastActive(b, now))
  );
  if (active.length === 0) return null;

  const followed = new Set(
    (prefs.followedTags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean)
  );
  const region = prefs.regionCode?.trim() || null;

  const both = active.find(
    (b) => matchesFollowed(b, followed) && matchesRegion(b, region)
  );
  if (both) return both;

  const byFollow = active.find((b) => matchesFollowed(b, followed));
  if (byFollow) return byFollow;

  const byRegion = active.find((b) => matchesRegion(b, region));
  if (byRegion) return byRegion;

  return active[0] ?? null;
}

/** Live squad broadcasts; prefer non-general slots when present. */
export function pickRecruitingSquadBroadcasts(
  broadcasts: readonly CommonsBroadcastDto[],
  limit = 3,
  nowSecs = Math.floor(Date.now() / 1000)
): CommonsBroadcastDto[] {
  const squads = sortCommonsBroadcasts(
    broadcasts.filter(
      (b) => b.subject === 'squad' && isCommonsBroadcastActive(b, nowSecs)
    )
  );
  const recruiting = squads.filter((b) => b.slot && b.slot !== 'general' && b.slot !== 'user');
  const pool = recruiting.length > 0 ? recruiting : squads;
  return pool.slice(0, limit);
}
