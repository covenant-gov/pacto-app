import { describe, expect, it } from 'vitest';
import {
  createRegionProjection,
  createWorldProjection,
  projectPoint,
  projectedRadiusPx,
  softCircleFeature,
} from './projection';

describe('projection helpers', () => {
  const size = { width: 800, height: 420 };

  it('projects world points into the viewport', () => {
    const projection = createWorldProjection(size);
    const bay = projectPoint(projection, [-122.27, 37.8]);
    expect(bay).not.toBeNull();
    expect(bay![0]).toBeGreaterThan(0);
    expect(bay![0]).toBeLessThan(size.width);
    expect(bay![1]).toBeGreaterThan(0);
    expect(bay![1]).toBeLessThan(size.height);
  });

  it('fits a region so the soft radius is usable', () => {
    const center: [number, number] = [-122.27, 37.8];
    const projection = createRegionProjection(size, center, 50);
    const origin = projectPoint(projection, center);
    expect(origin).not.toBeNull();
    const r = projectedRadiusPx(projection, center, 50);
    expect(r).toBeGreaterThan(20);
    expect(r).toBeLessThan(size.width);
  });

  it('builds a soft circle polygon', () => {
    const feat = softCircleFeature([0, 0], 100);
    expect(feat.type).toBe('Feature');
    expect(feat.geometry.type).toBe('Polygon');
    expect(feat.geometry.coordinates[0].length).toBeGreaterThan(8);
  });
});
