import type { LandingMessages, Locale } from './types';
import { en } from './messages/en';
import { es } from './messages/es';

const catalogs: Record<Locale, LandingMessages> = { en, es };

export type { Locale, LandingMessages, LandingPageId } from './types';
export {
  localePath,
  absolutePageUrl,
  absoluteOgImageUrl,
  alternateLocale,
  localePrefix,
  ogImageAssetPath,
  OG_IMAGE_CACHE_VERSION,
  siteBase,
  siteAssetUrl,
} from './paths';
export { landingNavigationType, shouldReplaceEnglishWithSpanish } from './lang-redirect';

export function getMessages(locale: Locale): LandingMessages {
  return catalogs[locale];
}

export const LANG_STORAGE_KEY = 'pacto_landing_lang';