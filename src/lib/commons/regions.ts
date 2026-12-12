import catalog from './regions.json';

export const PACTO_REGION_LABEL = 'pacto.region';

export const REQUIRED_METRO_CODES = [
  'us-ca-bayarea',
  'us-wa-seattle',
  'co-dc-bogota',
  'es-ct-barcelona',
  'co-ant-medellin',
] as const;

export type RegionLevel = 'country' | 'subdivision' | 'metro';

export interface RegionEntry {
  code: string;
  level: RegionLevel;
  parent: string | null;
  names: { en: string; es: string };
  center: [number, number];
  radiusKm: number;
  deprecated?: boolean;
  successor?: string;
}

interface RegionFile {
  regions: RegionEntry[];
}

const FILE = catalog as RegionFile;

export const REGION_ENTRIES: readonly RegionEntry[] = FILE.regions;

const BY_CODE = new Map(REGION_ENTRIES.map((r) => [r.code, r]));

function normalizeCode(code: string): string {
  return code.trim().toLowerCase();
}

export function getRegion(code: string): RegionEntry | undefined {
  return BY_CODE.get(normalizeCode(code));
}

/** Walk `successor` while `deprecated`; returns the live entry or undefined. */
export function resolveRegion(code: string): RegionEntry | undefined {
  let current = getRegion(code);
  const seen = new Set<string>();
  while (current?.deprecated && current.successor) {
    if (seen.has(current.code)) return undefined;
    seen.add(current.code);
    current = getRegion(current.successor);
  }
  if (!current || current.deprecated) return undefined;
  return current;
}

/** Country → … → leaf, after resolving deprecated codes. */
export function ancestry(code: string): RegionEntry[] {
  const leaf = resolveRegion(code);
  if (!leaf) return [];
  const chain: RegionEntry[] = [];
  let cur: RegionEntry | undefined = leaf;
  const seen = new Set<string>();
  while (cur && !seen.has(cur.code)) {
    seen.add(cur.code);
    chain.push(cur);
    cur = cur.parent ? getRegion(cur.parent) : undefined;
  }
  return chain.reverse();
}

export function children(code: string): RegionEntry[] {
  const parent = normalizeCode(code);
  return REGION_ENTRIES.filter((r) => r.parent === parent && !r.deprecated);
}

export function displayName(code: string, locale: string): string {
  const row = resolveRegion(code) ?? getRegion(code);
  if (!row) return code;
  const lang = locale.toLowerCase().startsWith('es') ? 'es' : 'en';
  return row.names[lang] || row.names.en;
}

export function countryHasSubdivisions(countryCode: string): boolean {
  return children(countryCode).some((c) => c.level === 'subdivision');
}

export function isValidRegionCode(code: string | null | undefined): boolean {
  if (!code || !code.trim()) return false;
  return resolveRegion(code) != null;
}

/** Most specific live code among NIP-32 `l` values. */
export function leafRegionCode(codes: readonly string[]): string | undefined {
  const rank: Record<RegionLevel, number> = { country: 1, subdivision: 2, metro: 3 };
  let best: RegionEntry | undefined;
  for (const raw of codes) {
    const row = resolveRegion(raw);
    if (!row) continue;
    if (!best || rank[row.level] > rank[best.level] || row.code.length > best.code.length) {
      best = row;
    }
  }
  return best?.code;
}

export function regionMatchesFilter(broadcastCode: string | null | undefined, filterCode: string): boolean {
  if (!broadcastCode) return false;
  const wanted = resolveRegion(filterCode);
  if (!wanted) return false;
  return ancestry(broadcastCode).some((r) => r.code === wanted.code);
}
