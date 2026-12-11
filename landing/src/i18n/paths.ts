import type { Locale } from './types';

const SITE_ORIGIN = 'https://covenant-gov.github.io';
const SITE_BASE = '/pacto-app/';

export function localePrefix(locale: Locale): string {
  return locale === 'es' ? 'es/' : '';
}

export function siteBase(baseUrl: string = import.meta.env.BASE_URL): string {
  return baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
}

/** Shared files under `public/` — never locale-prefixed. */
export function siteAssetUrl(
  relativePath: string,
  baseUrl: string = import.meta.env.BASE_URL,
): string {
  return `${siteBase(baseUrl)}${relativePath.replace(/^\//, '')}`;
}

/** Path segment after site base, e.g. `how-it-works/` or `` for home. */
export function localePath(
  locale: Locale,
  logicalPath = '',
  baseUrl: string = import.meta.env.BASE_URL,
): string {
  return `${siteBase(baseUrl)}${localePrefix(locale)}${logicalPath}`;
}

export function absolutePageUrl(locale: Locale, logicalPath = ''): string {
  return new URL(`${localePrefix(locale)}${logicalPath}`, `${SITE_ORIGIN}${SITE_BASE}`).href;
}

export function alternateLocale(current: Locale): Locale {
  return current === 'en' ? 'es' : 'en';
}
