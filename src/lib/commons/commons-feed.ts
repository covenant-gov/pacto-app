import { getTopicGroup, topicGroupFilterSlugs } from '../topics/topics';
import { regionMatchesFilter } from './regions';
import type { CommonsBroadcastDto } from './types';
import { commonsSlotOf } from './types';

export type CommonsSubjectFilter = 'both' | 'squads' | 'users';
export type CommonsAudienceFilter = 'any' | 'new_user' | 'active_user';

export type CommonsBrowseMode = 'categories' | 'latest';

export interface CommonsFeedFilters {
  /** Focused search: AND by default; bundle open uses OR. */
  tags: string[];
  tagMatch?: 'and' | 'or';
  /** Category browse: broadcast must include any tag in the category. Mutually exclusive with `tags`. */
  categoryId: string | null;
  subjectFilter: CommonsSubjectFilter;
  audienceFilter: CommonsAudienceFilter;
  regionCode?: string | null;
}

export const DEFAULT_COMMONS_FEED_FILTERS: CommonsFeedFilters = {
  tags: [],
  tagMatch: 'and',
  categoryId: null,
  subjectFilter: 'both',
  audienceFilter: 'any',
  regionCode: null,
};

export const COMMONS_FEED_REFRESH_MS = 60_000;

export function isCommonsBroadcastActive(
  broadcast: CommonsBroadcastDto,
  nowSecs = Math.floor(Date.now() / 1000)
): boolean {
  return broadcast.expiresAt > nowSecs;
}

export function dedupeCommonsBroadcasts(broadcasts: CommonsBroadcastDto[]): CommonsBroadcastDto[] {
  const byKey = new Map<string, CommonsBroadcastDto>();
  for (const broadcast of broadcasts) {
    const key = `${broadcast.authorNpub}:${broadcast.subject}:${broadcast.subjectId}:${commonsSlotOf(broadcast)}`;
    const existing = byKey.get(key);
    if (!existing || broadcast.createdAt > existing.createdAt) {
      byKey.set(key, broadcast);
    }
  }
  return [...byKey.values()];
}

export function sortCommonsBroadcasts(broadcasts: CommonsBroadcastDto[]): CommonsBroadcastDto[] {
  return [...broadcasts].sort((a, b) => b.createdAt - a.createdAt);
}

function matchesSubjectFilter(
  broadcast: CommonsBroadcastDto,
  subjectFilter: CommonsSubjectFilter
): boolean {
  if (subjectFilter === 'both') return true;
  if (subjectFilter === 'squads') return broadcast.subject === 'squad';
  return broadcast.subject === 'user';
}

function matchesAudienceFilter(
  broadcast: CommonsBroadcastDto,
  audienceFilter: CommonsAudienceFilter
): boolean {
  if (audienceFilter === 'any') return true;
  return broadcast.subject === 'user' && broadcast.audience === audienceFilter;
}

function matchesTagFilter(
  broadcast: CommonsBroadcastDto,
  tags: string[],
  categoryId: string | null,
  tagMatch: 'and' | 'or' = 'and'
): boolean {
  const eventTags = new Set(broadcast.tags.map((t) => t.toLowerCase()));

  if (tags.length > 0) {
    const wanted = tags.map((t) => t.toLowerCase());
    return tagMatch === 'or'
      ? wanted.some((t) => eventTags.has(t))
      : wanted.every((t) => eventTags.has(t));
  }

  // Category tile search: any group slug or leaf tag qualifies.
  if (categoryId) {
    const group = getTopicGroup(categoryId);
    if (!group) return true;
    const slugs = topicGroupFilterSlugs(group).map((t) => t.toLowerCase());
    return slugs.some((t) => eventTags.has(t));
  }

  return true;
}

export function filterCommonsBroadcasts(
  broadcasts: CommonsBroadcastDto[],
  filters: CommonsFeedFilters,
  nowSecs = Math.floor(Date.now() / 1000),
  hiddenEventIds: ReadonlySet<string> = new Set(),
  mutedTags: ReadonlySet<string> = new Set()
): CommonsBroadcastDto[] {
  const muted = new Set([...mutedTags].map((t) => t.toLowerCase()));
  return broadcasts
    .filter((b) => isCommonsBroadcastActive(b, nowSecs))
    .filter((b) => matchesSubjectFilter(b, filters.subjectFilter))
    .filter((b) => matchesAudienceFilter(b, filters.audienceFilter))
    .filter((b) => matchesTagFilter(b, filters.tags, filters.categoryId, filters.tagMatch ?? 'and'))
    .filter((b) => {
      const wanted = filters.regionCode?.trim();
      if (!wanted) return true;
      return regionMatchesFilter(b.regionCode, wanted);
    })
    .filter((b) => !hiddenEventIds.has(b.eventId))
    .filter((b) => !b.tags.some((t) => muted.has(t.toLowerCase())));
}

export function prepareCommonsFeed(
  broadcasts: CommonsBroadcastDto[],
  filters: CommonsFeedFilters,
  hiddenEventIds: ReadonlySet<string> = new Set(),
  mutedTags: ReadonlySet<string> = new Set()
): CommonsBroadcastDto[] {
  return sortCommonsBroadcasts(
    filterCommonsBroadcasts(
      dedupeCommonsBroadcasts(broadcasts),
      filters,
      undefined,
      hiddenEventIds,
      mutedTags
    )
  );
}
