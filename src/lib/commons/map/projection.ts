import { geoEqualEarth, geoCircle, geoPath, type GeoProjection, type GeoPermissibleObjects } from 'd3-geo';
import type { Feature, MultiPolygon, Polygon } from 'geojson';

const EARTH_RADIUS_KM = 6371;

export interface MapSize {
  width: number;
  height: number;
}

export function createWorldProjection(size: MapSize): GeoProjection {
  return geoEqualEarth()
    .fitExtent(
      [
        [8, 8],
        [size.width - 8, size.height - 8],
      ],
      { type: 'Sphere' }
    )
    .precision(0.5);
}

/** Fit projection to a catalog region: soft circle of `radiusKm` around `center` [lon, lat]. */
export function createRegionProjection(
  size: MapSize,
  center: [number, number],
  radiusKm: number
): GeoProjection {
  const circle = geoCircle()
    .center(center)
    .radius(angularDegrees(radiusKm * 1.35))();
  return geoEqualEarth()
    .fitExtent(
      [
        [24, 24],
        [size.width - 24, size.height - 24],
      ],
      circle
    )
    .precision(0.5);
}

export function pathGenerator(projection: GeoProjection) {
  return geoPath(projection);
}

export function projectPoint(
  projection: GeoProjection,
  center: [number, number]
): [number, number] | null {
  const p = projection(center);
  if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return null;
  return [p[0], p[1]];
}

/** Pixel radius for a geographic circle of `radiusKm` at `center`, sampled along the equatorward edge. */
export function projectedRadiusPx(
  projection: GeoProjection,
  center: [number, number],
  radiusKm: number
): number {
  const origin = projectPoint(projection, center);
  if (!origin) return 0;
  const edgeLon = center[0];
  const edgeLat = center[1] + angularDegrees(radiusKm);
  const edge = projectPoint(projection, [edgeLon, Math.min(89, Math.max(-89, edgeLat))]);
  if (!edge) return 0;
  const dx = edge[0] - origin[0];
  const dy = edge[1] - origin[1];
  return Math.sqrt(dx * dx + dy * dy);
}

export function softCircleFeature(
  center: [number, number],
  radiusKm: number
): Feature<Polygon> {
  return {
    type: 'Feature',
    properties: {},
    geometry: geoCircle().center(center).radius(angularDegrees(radiusKm))(),
  };
}

export function renderPath(projection: GeoProjection, object: GeoPermissibleObjects): string {
  return pathGenerator(projection)(object) ?? '';
}

export function renderFeaturePath(
  projection: GeoProjection,
  feat: Feature<Polygon | MultiPolygon>
): string {
  return renderPath(projection, feat);
}

function angularDegrees(radiusKm: number): number {
  return (radiusKm / EARTH_RADIUS_KM) * (180 / Math.PI);
}

/** Log visual weight in 0..1 for circle fill/stroke emphasis. */
export function countVisualWeight(count: number): number {
  if (count <= 0) return 0;
  return Math.min(1, Math.log1p(count) / Math.log1p(64));
}
