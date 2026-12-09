import { afterEach, describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { DEFAULT_THEME, THEME_OPTIONS, theme } from '../../stores/theme';
import { cycleTheme, nextTheme } from './cycle-theme';

describe('cycleTheme', () => {
  afterEach(() => {
    theme.set(DEFAULT_THEME);
  });

  it('wraps THEME_OPTIONS', () => {
    const last = THEME_OPTIONS[THEME_OPTIONS.length - 1]?.value;
    const first = THEME_OPTIONS[0]?.value;
    const second = THEME_OPTIONS[1]?.value;
    expect(last && first && second).toBeTruthy();
    if (!last || !first || !second) return;
    expect(nextTheme(last)).toBe(first);
    expect(nextTheme(first)).toBe(second);
    theme.set(last);
    expect(cycleTheme()).toBe(first);
    expect(get(theme)).toBe(first);
  });
});
