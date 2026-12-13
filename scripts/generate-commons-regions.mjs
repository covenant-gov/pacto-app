#!/usr/bin/env node
/**
 * One-shot generator for src/lib/commons/regions.json.
 * Does not add a runtime ISO package. Install generate deps locally:
 *   NODE_PATH=/tmp/iso-gen/node_modules node scripts/generate-commons-regions.mjs
 */
import { createRequire } from 'node:module';
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'src/lib/commons/regions.json');

const SUBDIVISION_COUNTRIES = [
  'US',
  'CA',
  'MX',
  'CO',
  'ES',
  'FR',
  'DE',
  'GB',
  'BR',
  'AR',
  'CL',
  'PE',
  'EC',
  'IT',
  'NL',
  'PT',
  'AU',
];

const RADIUS = { country: 800, subdivision: 250, metro: 50 };

/** Extra ISO-style subdivisions missing from the iso-3166-2 snapshot. */
const EXTRA_SUBDIVISIONS = [
  {
    code: 'fr-idf',
    parent: 'fr',
    names: { en: 'Île-de-France', es: 'Isla de Francia' },
    center: [2.35, 48.86],
  },
];

const METROS = [
  { code: 'us-ca-bayarea', parent: 'us-ca', names: { en: 'Bay Area', es: 'Área de la Bahía' }, center: [-122.27, 37.8] },
  { code: 'us-wa-seattle', parent: 'us-wa', names: { en: 'Seattle', es: 'Seattle' }, center: [-122.33, 47.61] },
  { code: 'co-dc-bogota', parent: 'co-dc', names: { en: 'Bogotá', es: 'Bogotá' }, center: [-74.07, 4.71] },
  { code: 'es-ct-barcelona', parent: 'es-ct', names: { en: 'Barcelona', es: 'Barcelona' }, center: [2.17, 41.39] },
  { code: 'co-ant-medellin', parent: 'co-ant', names: { en: 'Medellín', es: 'Medellín' }, center: [-75.56, 6.25] },
  { code: 'us-ny-newyork', parent: 'us-ny', names: { en: 'New York', es: 'Nueva York' }, center: [-74.0, 40.71] },
  { code: 'us-ca-losangeles', parent: 'us-ca', names: { en: 'Los Angeles', es: 'Los Ángeles' }, center: [-118.24, 34.05] },
  { code: 'us-il-chicago', parent: 'us-il', names: { en: 'Chicago', es: 'Chicago' }, center: [-87.63, 41.88] },
  { code: 'us-or-portland', parent: 'us-or', names: { en: 'Portland', es: 'Portland' }, center: [-122.68, 45.52] },
  { code: 'us-tx-austin', parent: 'us-tx', names: { en: 'Austin', es: 'Austin' }, center: [-97.74, 30.27] },
  { code: 'us-dc-washington', parent: 'us-dc', names: { en: 'Washington DC', es: 'Washington D. C.' }, center: [-77.04, 38.91] },
  { code: 'ca-on-toronto', parent: 'ca-on', names: { en: 'Toronto', es: 'Toronto' }, center: [-79.38, 43.65] },
  { code: 'ca-qc-montreal', parent: 'ca-qc', names: { en: 'Montreal', es: 'Montreal' }, center: [-73.57, 45.5] },
  { code: 'ca-bc-vancouver', parent: 'ca-bc', names: { en: 'Vancouver', es: 'Vancouver' }, center: [-123.12, 49.28] },
  { code: 'mx-cmx-mexicocity', parent: 'mx-cmx', names: { en: 'Mexico City', es: 'Ciudad de México' }, center: [-99.13, 19.43] },
  { code: 'co-vac-cali', parent: 'co-vac', names: { en: 'Cali', es: 'Cali' }, center: [-76.53, 3.45] },
  { code: 'pe-lim-lima', parent: 'pe-lim', names: { en: 'Lima', es: 'Lima' }, center: [-77.04, -12.05] },
  { code: 'ec-p-quito', parent: 'ec-p', names: { en: 'Quito', es: 'Quito' }, center: [-78.47, -0.18] },
  { code: 'cl-rm-santiago', parent: 'cl-rm', names: { en: 'Santiago', es: 'Santiago' }, center: [-70.67, -33.45] },
  { code: 'ar-c-buenosaires', parent: 'ar-c', names: { en: 'Buenos Aires', es: 'Buenos Aires' }, center: [-58.38, -34.6] },
  { code: 'br-sp-saopaulo', parent: 'br-sp', names: { en: 'São Paulo', es: 'São Paulo' }, center: [-46.63, -23.55] },
  { code: 'br-rj-riodejaneiro', parent: 'br-rj', names: { en: 'Rio de Janeiro', es: 'Río de Janeiro' }, center: [-43.17, -22.91] },
  { code: 'es-md-madrid', parent: 'es-md', names: { en: 'Madrid', es: 'Madrid' }, center: [-3.7, 40.42] },
  { code: 'es-vc-valencia', parent: 'es-vc', names: { en: 'Valencia', es: 'Valencia' }, center: [-0.38, 39.47] },
  { code: 'pt-11-lisbon', parent: 'pt-11', names: { en: 'Lisbon', es: 'Lisboa' }, center: [-9.14, 38.72] },
  { code: 'gb-lnd-london', parent: 'gb-lnd', names: { en: 'London', es: 'Londres' }, center: [-0.13, 51.51] },
  { code: 'fr-idf-paris', parent: 'fr-idf', names: { en: 'Paris', es: 'París' }, center: [2.35, 48.86] },
  { code: 'de-be-berlin', parent: 'de-be', names: { en: 'Berlin', es: 'Berlín' }, center: [13.4, 52.52] },
  { code: 'nl-nh-amsterdam', parent: 'nl-nh', names: { en: 'Amsterdam', es: 'Ámsterdam' }, center: [4.9, 52.37] },
  { code: 'it-25-milan', parent: 'it-25', names: { en: 'Milan', es: 'Milán' }, center: [9.19, 45.46] },
  { code: 'gr-athens', parent: 'gr', names: { en: 'Athens', es: 'Atenas' }, center: [23.73, 37.98] },
  { code: 'ke-nairobi', parent: 'ke', names: { en: 'Nairobi', es: 'Nairobi' }, center: [36.82, -1.29] },
  { code: 'za-capetown', parent: 'za', names: { en: 'Cape Town', es: 'Ciudad del Cabo' }, center: [18.42, -33.92] },
  { code: 'ng-lagos', parent: 'ng', names: { en: 'Lagos', es: 'Lagos' }, center: [3.38, 6.45] },
  { code: 'in-mumbai', parent: 'in', names: { en: 'Mumbai', es: 'Bombay' }, center: [72.88, 19.08] },
  { code: 'in-delhi', parent: 'in', names: { en: 'Delhi', es: 'Delhi' }, center: [77.21, 28.61] },
  { code: 'ph-manila', parent: 'ph', names: { en: 'Manila', es: 'Manila' }, center: [120.98, 14.6] },
  { code: 'id-jakarta', parent: 'id', names: { en: 'Jakarta', es: 'Yakarta' }, center: [106.85, -6.2] },
  { code: 'jp-tokyo', parent: 'jp', names: { en: 'Tokyo', es: 'Tokio' }, center: [139.69, 35.69] },
  { code: 'au-nsw-sydney', parent: 'au-nsw', names: { en: 'Sydney', es: 'Sídney' }, center: [151.21, -33.87] },
];

const DEPRECATED = [
  {
    code: 'us-ca-sf',
    parent: 'us-ca',
    names: { en: 'San Francisco', es: 'San Francisco' },
    center: [-122.42, 37.77],
    successor: 'us-ca-bayarea',
  },
];

function loadIso() {
  const tmpPkg = '/tmp/iso-gen/node_modules/i18n-iso-countries/package.json';
  const req = createRequire(existsSync(tmpPkg) ? tmpPkg : import.meta.url);
  const countries = req('i18n-iso-countries');
  const iso3166 = req('iso-3166-2');
  const worldCountries = req('world-countries');
  countries.registerLocale(req('i18n-iso-countries/langs/en.json'));
  countries.registerLocale(req('i18n-iso-countries/langs/es.json'));
  return { countries, iso3166, worldCountries };
}

function isoToCode(iso) {
  return String(iso).toLowerCase();
}

function countryCenter(worldCountries, alpha2) {
  const row = worldCountries.find((c) => c.cca2 === alpha2);
  if (!row?.latlng || row.latlng.length < 2) return [0, 0];
  const [lat, lon] = row.latlng;
  return [lon, lat];
}

function row(code, level, parent, names, center, radiusKm) {
  return {
    code,
    level,
    parent,
    names,
    center,
    radiusKm,
  };
}

function main() {
  const { countries, iso3166, worldCountries } = loadIso();
  const alpha2 = Object.keys(countries.getAlpha2Codes()).sort();
  const byCode = new Map();

  for (const cc of alpha2) {
    const code = isoToCode(cc);
    const en = countries.getName(cc, 'en') || cc;
    const es = countries.getName(cc, 'es') || en;
    byCode.set(
      code,
      row(code, 'country', null, { en, es }, countryCenter(worldCountries, cc), RADIUS.country)
    );
  }

  for (const cc of SUBDIVISION_COUNTRIES) {
    const country = iso3166.country(cc);
    if (!country?.sub) {
      throw new Error(`missing subdivisions for ${cc}`);
    }
    const parent = isoToCode(cc);
    const parentRow = byCode.get(parent);
    if (!parentRow) throw new Error(`missing country ${parent}`);
    for (const [iso, meta] of Object.entries(country.sub)) {
      const code = isoToCode(iso);
      if (byCode.has(code)) continue;
      const name = meta.name || iso;
      byCode.set(
        code,
        row(code, 'subdivision', parent, { en: name, es: name }, parentRow.center, RADIUS.subdivision)
      );
    }
  }

  for (const extra of EXTRA_SUBDIVISIONS) {
    if (byCode.has(extra.code)) continue;
    byCode.set(
      extra.code,
      row(
        extra.code,
        'subdivision',
        extra.parent,
        extra.names,
        extra.center,
        RADIUS.subdivision
      )
    );
  }

  for (const metro of METROS) {
    if (!byCode.has(metro.parent)) {
      throw new Error(`metro ${metro.code} missing parent ${metro.parent}`);
    }
    byCode.set(
      metro.code,
      row(metro.code, 'metro', metro.parent, metro.names, metro.center, RADIUS.metro)
    );
  }

  for (const d of DEPRECATED) {
    byCode.set(d.code, {
      ...row(d.code, 'metro', d.parent, d.names, d.center, RADIUS.metro),
      deprecated: true,
      successor: d.successor,
    });
  }

  const regions = [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code));
  const payload = { regions };
  writeFileSync(OUT, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`wrote ${regions.length} regions to ${OUT}`);
}

main();
