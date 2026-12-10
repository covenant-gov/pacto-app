import { describe, expect, it } from 'vitest';
import { activeFollowedRegions, isRegionFollowed, untilUnixFromDate } from './followed-regions';
import { regionMatchesFilter } from './regions';

describe('activeFollowedRegions', () => {
  it('drops expired and unknown codes', () => {
    const now = 1_700_000_000;
    const active = activeFollowedRegions(
      [
        { code: 'us-ca-bayarea', until: now - 1 },
        { code: 'es-ct-barcelona', until: now + 10 },
        { code: 'not-a-place' },
        { code: 'co-dc-bogota' },
      ],
      now
    );
    expect(active.map((r) => r.code)).toEqual(['es-ct-barcelona', 'co-dc-bogota']);
  });
});

describe('untilUnixFromDate', () => {
  it('parses YYYY-MM-DD as local end of day', () => {
    const unix = untilUnixFromDate('2027-06-15');
    expect(unix).not.toBeNull();
    const d = new Date(unix! * 1000);
    expect(d.getFullYear()).toBe(2027);
    expect(d.getMonth()).toBe(5);
    expect(d.getDate()).toBe(15);
    expect(d.getHours()).toBe(23);
  });

  it('rejects junk', () => {
    expect(untilUnixFromDate('nope')).toBeNull();
  });
});

describe('isRegionFollowed', () => {
  it('matches the live catalog code', () => {
    expect(isRegionFollowed([{ code: 'us-ca-bayarea' }], 'us-ca-bayarea')).toBe(true);
    expect(isRegionFollowed([{ code: 'us-ca-bayarea' }], 'us-ca')).toBe(false);
  });
});

describe('followed region ancestry', () => {
  it('parent follow surfaces metro-labeled events', () => {
    expect(regionMatchesFilter('us-ca-bayarea', 'us-ca')).toBe(true);
    expect(regionMatchesFilter('us-ca-bayarea', 'us')).toBe(true);
    expect(regionMatchesFilter('us-ca-bayarea', 'es-ct-barcelona')).toBe(false);
  });
});
