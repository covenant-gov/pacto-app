import { describe, expect, it } from 'vitest';
import {
  countriesFeatureCollection,
  countryFeatureForCode,
  landFeatureCollection,
} from './basemap';

describe('basemap', () => {
  it('loads offline Natural Earth 110m land and countries', () => {
    expect(landFeatureCollection.features.length).toBeGreaterThan(0);
    expect(countriesFeatureCollection.features.length).toBeGreaterThan(100);
  });

  it('resolves catalog country codes to outlines', () => {
    expect(countryFeatureForCode('us')?.properties?.name).toMatch(/United States/i);
    expect(countryFeatureForCode('co')).toBeTruthy();
    expect(countryFeatureForCode('xk')).toBeUndefined();
  });
});
