import { describe, expect, it } from 'vitest';
import catalog from './regions.json';
import {
  REQUIRED_METRO_CODES,
  REGION_ENTRIES,
  ancestry,
  children,
  countryHasSubdivisions,
  displayName,
  getRegion,
  isValidRegionCode,
  leafRegionCode,
  regionMatchesFilter,
  resolveRegion,
} from './regions';

describe('regions catalog', () => {
  it('loads from JSON with no fetch', () => {
    expect(catalog.regions.length).toBeGreaterThan(200);
    expect(REGION_ENTRIES).toHaveLength(catalog.regions.length);
  });

  it('gives every entry en and es names and a valid parent', () => {
    const codes = new Set(REGION_ENTRIES.map((r) => r.code));
    for (const row of REGION_ENTRIES) {
      expect(row.names.en.trim(), row.code).not.toBe('');
      expect(row.names.es.trim(), row.code).not.toBe('');
      expect(['country', 'subdivision', 'metro']).toContain(row.level);
      if (row.level === 'country') {
        expect(row.parent).toBeNull();
      } else {
        expect(row.parent, row.code).toBeTruthy();
        expect(codes.has(row.parent as string), `${row.code} parent ${row.parent}`).toBe(true);
      }
      expect(row.center).toHaveLength(2);
      expect(row.radiusKm).toBeGreaterThan(0);
    }
  });

  it('includes required metros', () => {
    for (const code of REQUIRED_METRO_CODES) {
      const row = getRegion(code);
      expect(row, code).toBeDefined();
      expect(row?.level).toBe('metro');
      expect(row?.deprecated).toBeFalsy();
    }
  });
});

describe('resolveRegion', () => {
  it('returns live codes unchanged', () => {
    expect(resolveRegion('us-ca-bayarea')?.code).toBe('us-ca-bayarea');
    expect(resolveRegion('US')?.code).toBe('us');
  });

  it('follows successor for deprecated codes', () => {
    expect(getRegion('us-ca-sf')?.deprecated).toBe(true);
    expect(resolveRegion('us-ca-sf')?.code).toBe('us-ca-bayarea');
  });

  it('rejects unknown codes', () => {
    expect(resolveRegion('not-a-place')).toBeUndefined();
    expect(isValidRegionCode('')).toBe(false);
    expect(isValidRegionCode('paypаl')).toBe(false);
  });
});

describe('ancestry and children', () => {
  it('returns country → subdivision → metro for Bay Area', () => {
    expect(ancestry('us-ca-bayarea').map((r) => r.code)).toEqual([
      'us',
      'us-ca',
      'us-ca-bayarea',
    ]);
  });

  it('returns two levels for California', () => {
    expect(ancestry('us-ca').map((r) => r.code)).toEqual(['us', 'us-ca']);
  });

  it('returns one level for a country', () => {
    expect(ancestry('co').map((r) => r.code)).toEqual(['co']);
  });

  it('lists children under a country that has subdivisions', () => {
    expect(countryHasSubdivisions('us')).toBe(true);
    expect(countryHasSubdivisions('gr')).toBe(false);
    expect(children('us').some((c) => c.code === 'us-ca')).toBe(true);
    expect(children('us-ca').some((c) => c.code === 'us-ca-bayarea')).toBe(true);
  });
});

describe('displayName', () => {
  it('uses JSON locale names', () => {
    expect(displayName('us-ca-bayarea', 'en')).toBe('Bay Area');
    expect(displayName('us-ca-bayarea', 'es')).toBe('Área de la Bahía');
    expect(displayName('us-ca-sf', 'en')).toBe('Bay Area');
  });
});

describe('leaf and filter', () => {
  it('picks the most specific live code', () => {
    expect(leafRegionCode(['us', 'us-ca', 'us-ca-bayarea'])).toBe('us-ca-bayarea');
    expect(leafRegionCode(['us-ca-sf', 'us'])).toBe('us-ca-bayarea');
  });

  it('matches a parent filter against a metro broadcast', () => {
    expect(regionMatchesFilter('us-ca-bayarea', 'us-ca')).toBe(true);
    expect(regionMatchesFilter('us-ca-bayarea', 'us')).toBe(true);
    expect(regionMatchesFilter('us-ca', 'us-ca-bayarea')).toBe(false);
    expect(regionMatchesFilter(null, 'us')).toBe(false);
  });
});
