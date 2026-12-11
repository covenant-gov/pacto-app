import { describe, expect, it } from 'vitest';
import { localePath, siteAssetUrl, siteBase } from './paths';

const BASE = '/pacto-app/';

describe('siteAssetUrl', () => {
  it('keeps shared assets off the Spanish locale prefix', () => {
    expect(siteAssetUrl('assets/about-problem.png', BASE)).toBe(
      '/pacto-app/assets/about-problem.png',
    );
    expect(siteAssetUrl('assets/about-problem.png', BASE)).not.toContain('/es/assets/');
    expect(localePath('es', '', BASE)).toBe('/pacto-app/es/');
  });

  it('normalizes a base without a trailing slash', () => {
    expect(siteBase('/pacto-app')).toBe('/pacto-app/');
    expect(siteAssetUrl('/assets/logo-hands.jpg', '/pacto-app')).toBe(
      '/pacto-app/assets/logo-hands.jpg',
    );
  });
});
