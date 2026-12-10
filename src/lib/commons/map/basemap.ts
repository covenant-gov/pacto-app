import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import landTopo from 'world-atlas/land-110m.json';
import countriesTopo from 'world-atlas/countries-110m.json';
import isoA2Numeric from './iso-a2-numeric.json';

type LandObjects = { land: GeometryCollection };
type CountryObjects = { countries: GeometryCollection };

const landTopology = landTopo as unknown as Topology<LandObjects>;
const countriesTopology = countriesTopo as unknown as Topology<CountryObjects>;

export type LandFeature = Feature<Polygon | MultiPolygon>;
export type CountryFeature = Feature<Polygon | MultiPolygon, { name?: string }> & { id?: string | number };

export const landFeatureCollection = feature(
  landTopology,
  landTopology.objects.land
) as FeatureCollection<Polygon | MultiPolygon>;

export const countriesFeatureCollection = feature(
  countriesTopology,
  countriesTopology.objects.countries
) as FeatureCollection<Polygon | MultiPolygon, { name?: string }>;

const BY_NUMERIC = new Map<string, CountryFeature>();
for (const f of countriesFeatureCollection.features) {
  if (f.id == null) continue;
  BY_NUMERIC.set(String(f.id), f as CountryFeature);
}

const A2_TO_NUMERIC = isoA2Numeric as Record<string, string>;

/** Country outline for a catalog country code (`us`, `co`, …), if present in Natural Earth 110m. */
export function countryFeatureForCode(countryCode: string): CountryFeature | undefined {
  const numeric = A2_TO_NUMERIC[countryCode.trim().toLowerCase()];
  if (!numeric) return undefined;
  return BY_NUMERIC.get(numeric);
}
