import { describe, expect, it } from 'vitest';
import { landingNavigationType, shouldReplaceEnglishWithSpanish } from './lang-redirect';

describe('shouldReplaceEnglishWithSpanish', () => {
  it('redirects a stored Spanish preference on a normal navigation', () => {
    expect(shouldReplaceEnglishWithSpanish('es', 'navigate')).toBe(true);
    expect(shouldReplaceEnglishWithSpanish('es', 'reload')).toBe(true);
  });

  it('does not redirect when Back or Forward restored the English page', () => {
    expect(shouldReplaceEnglishWithSpanish('es', 'back_forward')).toBe(false);
  });

  it('does not redirect when the stored preference is English or missing', () => {
    expect(shouldReplaceEnglishWithSpanish('en', 'navigate')).toBe(false);
    expect(shouldReplaceEnglishWithSpanish(null, 'navigate')).toBe(false);
  });
});

describe('landingNavigationType', () => {
  it('reads PerformanceNavigationTiming type', () => {
    expect(
      landingNavigationType({
        getEntriesByType: () => [{ type: 'back_forward' }],
      }),
    ).toBe('back_forward');
  });

  it('maps legacy TYPE_BACK_FORWARD (2) when Timing Level 2 is missing', () => {
    expect(landingNavigationType({ navigation: { type: 2 } })).toBe('back_forward');
  });
});
