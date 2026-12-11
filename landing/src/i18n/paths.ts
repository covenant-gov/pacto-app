import type { Locale } from './types';

const SITE_ORIGIN = 'https://covenant-gov.github.io';
const SITE_BASE = '/pacto-app/';

export function localePrefix(locale: Locale): string {
  return locale === 'es' ? 'es/' : '';
}

/** Path segment after site base, e.g. `how-it-works/` or `` for home. */
export function localePath(locale: Locale, logicalPath = ''): string {
  const base = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;
  return `${base}${localePrefix(locale)}${logicalPath}`;
}

export function absolutePageUrl(locale: Locale, logicalPath = ''): string {
  return new URL(`${localePrefix(locale)}${logicalPath}`, `${SITE_ORIGIN}${SITE_BASE}`).href;
}

export function alternateLocale(current: Locale): Locale {
  return current === 'en' ? 'es' : 'en';
}