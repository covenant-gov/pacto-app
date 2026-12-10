import { describe, expect, it } from 'vitest';
import {
  aggregateRegionCounts,
  canZoomInto,
  circlesForFocus,
  zoomPath,
} from './region-counts';
import { countVisualWeight } from './projection';

describe('aggregateRegionCounts', () => {
  it('rolls leaf counts up through ancestry', () => {
    const counts = aggregateRegionCounts(
      [{ regionCode: 'us-ca-bayarea' }, { regionCode: 'us-ca-bayarea' }, { regionCode: null }],
      [{ visibility: 'public', regionCode: 'us-wa-seattle' }]
    );
    expect(counts.get('us-ca-bayarea')).toBe(2);
    expect(counts.get('us-ca')).toBe(2);
    expect(counts.get('us')).toBe(3);
    expect(counts.get('us-wa-seattle')).toBe(1);
    expect(counts.get('us-wa')).toBe(1);
  });

  it('ignores private squads and unknown codes', () => {
    const counts = aggregateRegionCounts(
      [{ regionCode: 'not-a-place' }],
      [
        { visibility: 'private', regionCode: 'us-ca-bayarea' },
        { visibility: 'public', regionCode: 'us' },
      ]
    );
    expect(counts.get('us-ca-bayarea')).toBeUndefined();
    expect(counts.get('us')).toBe(1);
  });
});

describe('circlesForFocus', () => {
  it('shows countries at world level', () => {
    const counts = aggregateRegionCounts([
      { regionCode: 'us-ca-bayarea' },
      { regionCode: 'co-dc-bogota' },
    ]);
    const rows = circlesForFocus(counts, null);
    expect(rows.map((r) => r.region.code).sort()).toEqual(['co', 'us']);
    expect(rows.find((r) => r.region.code === 'us')?.count).toBe(1);
  });

  it('shows subdivision children under a country', () => {
    const counts = aggregateRegionCounts([
      { regionCode: 'us-ca-bayarea' },
      { regionCode: 'us-wa-seattle' },
    ]);
    const rows = circlesForFocus(counts, 'us');
    expect(rows.map((r) => r.region.code).sort()).toEqual(['us-ca', 'us-wa']);
  });

  it('shows metro children under a subdivision', () => {
    const counts = aggregateRegionCounts([{ regionCode: 'us-ca-bayarea' }]);
    const rows = circlesForFocus(counts, 'us-ca');
    expect(rows.map((r) => r.region.code)).toEqual(['us-ca-bayarea']);
    expect(canZoomInto(counts, 'us-ca')).toBe(true);
  });

  it('at a leaf shows the focused region itself', () => {
    const counts = aggregateRegionCounts([{ regionCode: 'us-ca-bayarea' }]);
    const rows = circlesForFocus(counts, 'us-ca-bayarea');
    expect(rows.map((r) => r.region.code)).toEqual(['us-ca-bayarea']);
    expect(canZoomInto(counts, 'us-ca-bayarea')).toBe(false);
  });
});

describe('zoomPath', () => {
  it('returns ancestry for a leaf', () => {
    expect(zoomPath('us-ca-bayarea').map((r) => r.code)).toEqual([
      'us',
      'us-ca',
      'us-ca-bayarea',
    ]);
    expect(zoomPath(null)).toEqual([]);
  });
});

describe('countVisualWeight', () => {
  it('is zero for empty and increases with log count', () => {
    expect(countVisualWeight(0)).toBe(0);
    expect(countVisualWeight(1)).toBeGreaterThan(0);
    expect(countVisualWeight(8)).toBeGreaterThan(countVisualWeight(1));
    expect(countVisualWeight(64)).toBe(1);
  });
});
