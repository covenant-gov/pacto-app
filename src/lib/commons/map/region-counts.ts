import {
  ancestry,
  children,
  resolveRegion,
  type RegionEntry,
  type RegionLevel,
} from '../regions';

export interface RegionCountSource {
  /** Leaf region code on a broadcast (or null/undefined if unset). */
  regionCode?: string | null;
}

export interface RegionSquadSource {
  visibility?: 'public' | 'private';
  regionCode?: string | null;
}

export interface RegionCountRow {
  region: RegionEntry;
  count: number;
}

/**
 * Aggregate opt-in counts: each broadcast/squad leaf increments that code and every ancestor.
 * Public squads with a region count once; private squads are ignored.
 */
export function aggregateRegionCounts(
  broadcasts: readonly RegionCountSource[],
  squads: readonly RegionSquadSource[] = []
): Map<string, number> {
  const counts = new Map<string, number>();

  const bump = (raw: string | null | undefined) => {
    if (!raw?.trim()) return;
    const chain = ancestry(raw);
    if (chain.length === 0) return;
    for (const row of chain) {
      counts.set(row.code, (counts.get(row.code) ?? 0) + 1);
    }
  };

  for (const b of broadcasts) bump(b.regionCode);
  for (const s of squads) {
    if (s.visibility !== 'public') continue;
    bump(s.regionCode);
  }

  return counts;
}

/** Circles to draw at the current zoom focus (`null` = world → countries). */
export function circlesForFocus(
  counts: Map<string, number>,
  focusCode: string | null
): RegionCountRow[] {
  const rows: RegionCountRow[] = [];

  if (focusCode == null) {
    for (const [code, count] of counts) {
      if (count < 1) continue;
      const region = resolveRegion(code);
      if (!region || region.level !== 'country') continue;
      rows.push({ region, count });
    }
    return sortRows(rows);
  }

  const focus = resolveRegion(focusCode);
  if (!focus) return [];

  const kids = children(focus.code);
  const childLevel: RegionLevel | null =
    focus.level === 'country'
      ? kids.some((k) => k.level === 'subdivision')
        ? 'subdivision'
        : kids.some((k) => k.level === 'metro')
          ? 'metro'
          : null
      : focus.level === 'subdivision'
        ? 'metro'
        : null;

  if (!childLevel) {
    const count = counts.get(focus.code) ?? 0;
    if (count < 1) return [];
    return [{ region: focus, count }];
  }

  for (const child of kids) {
    if (child.level !== childLevel) continue;
    const count = counts.get(child.code) ?? 0;
    if (count < 1) continue;
    rows.push({ region: child, count });
  }
  return sortRows(rows);
}

/** Breadcrumb codes from world → focus (inclusive). */
export function zoomPath(focusCode: string | null): RegionEntry[] {
  if (!focusCode) return [];
  return ancestry(focusCode);
}

/** Whether the focus still has child circles to drill into. */
export function canZoomInto(counts: Map<string, number>, code: string): boolean {
  const focus = resolveRegion(code);
  if (!focus || focus.level === 'metro') return false;
  const rows = circlesForFocus(counts, code);
  return rows.some((r) => r.region.code !== focus.code);
}

function sortRows(rows: RegionCountRow[]): RegionCountRow[] {
  return rows.sort((a, b) => b.count - a.count || a.region.code.localeCompare(b.region.code));
}
