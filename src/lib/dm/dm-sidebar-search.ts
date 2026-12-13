import type { DmSidebarCategory } from '../../stores/dm';

export type DmSearchFields = {
  npub: string;
  shownName: string;
  nickname?: string | null;
};

export type DmSearchBucket<T extends { npub: string }> = {
  category: DmSidebarCategory;
  entries: readonly T[];
};

/** Case-insensitive substring match on npub, shown name, and local nickname. */
export function matchesDmSearch(fields: DmSearchFields, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  if (fields.npub.toLowerCase().includes(q)) return true;
  if (fields.shownName.toLowerCase().includes(q)) return true;
  const nick = fields.nickname?.trim().toLowerCase() ?? '';
  return nick.length > 0 && nick.includes(q);
}

/** First matching bucket wins; later lists skip already-hit npubs. */
export function collectDmSearchHits<T extends { npub: string }>(
  buckets: readonly DmSearchBucket<T>[],
  query: string,
  fieldsFor: (entry: T) => DmSearchFields,
): { entry: T; category: DmSidebarCategory }[] {
  if (query.trim() === '') return [];
  const hits: { entry: T; category: DmSidebarCategory }[] = [];
  const seen = new Set<string>();
  for (const bucket of buckets) {
    for (const entry of bucket.entries) {
      if (seen.has(entry.npub)) continue;
      if (!matchesDmSearch(fieldsFor(entry), query)) continue;
      seen.add(entry.npub);
      hits.push({ entry, category: bucket.category });
    }
  }
  return hits;
}
