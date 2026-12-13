import { regionMatchesFilter } from './regions';
import type { CommonsBroadcastDto } from './types';
import { isCommonsBroadcastActive, sortCommonsBroadcasts } from './commons-feed';

export type FeaturedBroadcastPrefs = {
  followedTags?: readonly string[];
  regionCode?: string | null;
  followedRegionCodes?: readonly string[];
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

function matchesAnyRegion(
  broadcast: CommonsBroadcastDto,
  codes: readonly string[]
): boolean {
  return codes.some((code) => matchesRegion(broadcast, code));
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
  const followedRegions = (prefs.followedRegionCodes ?? [])
    .map((c) => c.trim())
    .filter(Boolean);
  const regionCodes = region ? [region, ...followedRegions] : followedRegions;

  const both = active.find(
    (b) => matchesFollowed(b, followed) && matchesAnyRegion(b, regionCodes)
  );
  if (both) return both;

  const byFollow = active.find((b) => matchesFollowed(b, followed));
  if (byFollow) return byFollow;

  const byRegion = active.find((b) => matchesAnyRegion(b, regionCodes));
  if (byRegion) return byRegion;

  return active[0] ?? null;
}

export type RecruitingPickPrefs = {
  followedTags?: readonly string[];
  regionCode?: string | null;
};

function matchesRecruitingPrefs(
  broadcast: CommonsBroadcastDto,
  prefs: RecruitingPickPrefs
): boolean {
  const followed = new Set(
    (prefs.followedTags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean)
  );
  if (followed.size > 0 && matchesFollowed(broadcast, followed)) return true;
  return matchesRegion(broadcast, prefs.regionCode);
}

/** Live squad broadcasts; prefer non-general slots, then followed tags or region. */
export function pickRecruitingSquadBroadcasts(
  broadcasts: readonly CommonsBroadcastDto[],
  limit = 3,
  nowSecs = Math.floor(Date.now() / 1000),
  prefs: RecruitingPickPrefs = {}
): CommonsBroadcastDto[] {
  const squads = sortCommonsBroadcasts(
    broadcasts.filter(
      (b) => b.subject === 'squad' && isCommonsBroadcastActive(b, nowSecs)
    )
  );
  const recruiting = squads.filter((b) => b.slot && b.slot !== 'general' && b.slot !== 'user');
  const pool = recruiting.length > 0 ? recruiting : squads;
  const matched = pool.filter((b) => matchesRecruitingPrefs(b, prefs));
  const rest = pool.filter((b) => !matchesRecruitingPrefs(b, prefs));
  return [...matched, ...rest].slice(0, limit);
}
