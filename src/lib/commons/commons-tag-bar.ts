import { isCommonsBroadcastActive } from './commons-feed';
import { isReservedCommonsTag, normalizeCommonsTag } from './tags';
import type { CommonsBroadcastDto } from './types';

export const COMMONS_TAG_BAR_CAP = 40;

export interface CommonsTagBarItem {
  slug: string;
  followed: boolean;
}

export function buildCommonsTagBar(input: {
  followed: readonly string[];
  trending: readonly string[];
  broadcasts: readonly CommonsBroadcastDto[];
  muted: readonly string[];
  nowSecs: number;
}): CommonsTagBarItem[] {
  const followedSlugs = acceptAll(input.followed);
  const followedSet = new Set(followedSlugs);
  const muted = new Set(acceptAll(input.muted));
  const ordered = dedupe([
    ...followedSlugs,
    ...acceptAll(input.trending),
    ...liveTags(input.broadcasts, input.nowSecs),
  ]);
  const visible = ordered.filter((slug) => !muted.has(slug)).slice(0, COMMONS_TAG_BAR_CAP);
  return visible.map((slug) => ({ slug, followed: followedSet.has(slug) }));
}

function acceptAll(raw: readonly string[]): string[] {
  const out: string[] = [];
  for (const item of raw) {
    const slug = accept(item);
    if (slug) out.push(slug);
  }
  return out;
}

function accept(raw: string): string | null {
  const slug = normalizeCommonsTag(raw);
  if (!slug || isReservedCommonsTag(slug)) return null;
  return slug;
}

function dedupe(slugs: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const slug of slugs) {
    if (seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
  }
  return out;
}

function liveTags(broadcasts: readonly CommonsBroadcastDto[], nowSecs: number): string[] {
  const stats = new Map<string, { count: number; newest: number }>();
  for (const broadcast of broadcasts) {
    if (!isCommonsBroadcastActive(broadcast, nowSecs)) continue;
    const seen = new Set<string>();
    for (const raw of broadcast.tags) {
      const slug = accept(raw);
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      const current = stats.get(slug);
      if (!current) {
        stats.set(slug, { count: 1, newest: broadcast.createdAt });
      } else {
        current.count += 1;
        if (broadcast.createdAt > current.newest) current.newest = broadcast.createdAt;
      }
    }
  }
  return [...stats.entries()]
    .sort((a, b) => {
      if (b[1].count !== a[1].count) return b[1].count - a[1].count;
      if (b[1].newest !== a[1].newest) return b[1].newest - a[1].newest;
      if (a[0] < b[0]) return -1;
      if (a[0] > b[0]) return 1;
      return 0;
    })
    .map(([slug]) => slug);
}
