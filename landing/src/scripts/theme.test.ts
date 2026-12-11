import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolvePreference, themeChoiceFromHit } from './theme';

describe('resolvePreference', () => {
  it('returns a stored light or dark value', () => {
    expect(resolvePreference('dark', false)).toBe('dark');
    expect(resolvePreference('light', true)).toBe('light');
  });

  it('follows prefers-color-scheme when nothing is stored', () => {
    expect(resolvePreference(null, true)).toBe('dark');
    expect(resolvePreference(null, false)).toBe('light');
  });

  it('treats unknown stored values as unset', () => {
    expect(resolvePreference('system', true)).toBe('dark');
    expect(resolvePreference('', false)).toBe('light');
  });
});

describe('themeChoiceFromHit', () => {
  it('ignores a click on the icon for the active mode', () => {
    expect(themeChoiceFromHit('light', 'light')).toBeNull();
    expect(themeChoiceFromHit('dark', 'dark')).toBeNull();
  });

  it('selects the other icon and toggles button chrome', () => {
    expect(themeChoiceFromHit('dark', 'light')).toBe('dark');
    expect(themeChoiceFromHit('light', 'dark')).toBe('light');
    expect(themeChoiceFromHit('chrome', 'light')).toBe('dark');
    expect(themeChoiceFromHit('chrome', 'dark')).toBe('light');
  });
});

describe('landing theme contract', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const themeSrc = readFileSync(join(here, 'theme.ts'), 'utf8');
  const layoutSrc = readFileSync(join(here, '../layouts/BaseLayout.astro'), 'utf8');

  it('applies html data-mode, not html data-theme', () => {
    expect(themeSrc).toContain('root.dataset.mode');
    expect(themeSrc).toContain('delete root.dataset.theme');
    expect(layoutSrc).toContain('document.documentElement.dataset.mode');
  });

  it('keeps theme-color on the night-watch rail', () => {
    expect(themeSrc).toContain("#0A0E10");
    expect(layoutSrc).toContain('content="#0A0E10"');
  });
});
