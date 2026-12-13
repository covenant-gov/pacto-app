import { get } from 'svelte/store';
import { setTheme, theme, THEME_OPTIONS, type Theme } from '../../stores/theme';

export function nextTheme(current: Theme): Theme {
  const index = THEME_OPTIONS.findIndex((option) => option.value === current);
  const next = THEME_OPTIONS[(index + 1) % THEME_OPTIONS.length];
  return next?.value ?? THEME_OPTIONS[0].value;
}

export function cycleTheme(): Theme {
  const next = nextTheme(get(theme));
  setTheme(next);
  return next;
}
