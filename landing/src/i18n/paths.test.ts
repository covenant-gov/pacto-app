import { describe, expect, it } from 'vitest';
import {
  absoluteOgImageUrl,
  localePath,
  ogImageAssetPath,
  siteAssetUrl,
  siteBase,
} from './paths';

const BASE = '/pacto-app/';

describe('siteAssetUrl', () => {
  it('keeps shared assets off the Spanish locale prefix', () => {
    expect(siteAssetUrl('assets/logo-hands.jpg', BASE)).toBe(
      '/pacto-app/assets/logo-hands.jpg',
    );
    expect(siteAssetUrl('assets/logo-hands.jpg', BASE)).not.toContain('/es/assets/');
    expect(siteAssetUrl('fonts/inter-400.woff2', BASE)).toBe('/pacto-app/fonts/inter-400.woff2');
    expect(localePath('es', '', BASE)).toBe('/pacto-app/es/');
    expect(localePath('en', '', BASE)).toBe('/pacto-app/');
  });

  it('normalizes a base without a trailing slash', () => {
    expect(siteBase('/pacto-app')).toBe('/pacto-app/');
    expect(siteAssetUrl('/assets/logo-hands.jpg', '/pacto-app')).toBe(
      '/pacto-app/assets/logo-hands.jpg',
    );
  });
});

describe('ogImageAssetPath', () => {
  it('picks the English card with a cache-bust query', () => {
    expect(ogImageAssetPath('en')).toBe('assets/og-image.jpg?v=2');
  });

  it('picks the Spanish card with a cache-bust query', () => {
    expect(ogImageAssetPath('es')).toBe('assets/og-image-es.jpg?v=2');
  });

  it('resolves absolute OG URLs under the site assets root', () => {
    expect(absoluteOgImageUrl('en')).toBe(
      'https://covenant-gov.github.io/pacto-app/assets/og-image.jpg?v=2',
    );
    expect(absoluteOgImageUrl('es')).toBe(
      'https://covenant-gov.github.io/pacto-app/assets/og-image-es.jpg?v=2',
    );
    expect(absoluteOgImageUrl('es')).not.toContain('/es/assets/');
  });
});
