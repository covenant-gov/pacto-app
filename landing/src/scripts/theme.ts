const STORAGE_KEY = 'pacto_landing_theme';
const THEME_COLOR_DARK = '#0B0F17';
const THEME_COLOR_LIGHT = '#F2F3F5';

export type ThemePreference = 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

/** Stored light/dark wins; otherwise OS preference; otherwise light. */
export function resolvePreference(
  stored: string | null,
  prefersDark: boolean
): ResolvedTheme {
  if (stored === 'dark' || stored === 'light') return stored;
  return prefersDark ? 'dark' : 'light';
}

function prefersDarkScheme(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches)
  );
}

export function readPreference(): ThemePreference {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  return resolvePreference(stored, prefersDarkScheme());
}

export function resolveTheme(preference: ThemePreference = readPreference()): ResolvedTheme {
  return preference;
}

export function syncThemeColor(resolved: ResolvedTheme = resolveTheme()) {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? THEME_COLOR_DARK : THEME_COLOR_LIGHT);
}

export function applyTheme(preference: ThemePreference = readPreference()): ResolvedTheme {
  const resolved = resolveTheme(preference);
  const root = document.documentElement;
  root.dataset.theme = resolved;
  delete root.dataset.mode;
  root.style.colorScheme = resolved;
  syncThemeColor(resolved);
  return resolved;
}

export function writePreference(preference: ThemePreference) {
  try {
    localStorage.setItem(STORAGE_KEY, preference);
  } catch {
    /* ignore */
  }
}

export function toggleTheme(): ResolvedTheme {
  const next = resolveTheme() === 'dark' ? 'light' : 'dark';
  writePreference(next);
  return applyTheme(next);
}

type ThemeCopy = {
  switchToDark?: string;
  switchToLight?: string;
  toLight?: string;
  toDark?: string;
};

function readThemeCopy(): ThemeCopy {
  try {
    const el = document.getElementById('pacto-landing-ui');
    if (el?.textContent) {
      const ui = JSON.parse(el.textContent) as { theme?: ThemeCopy };
      return ui.theme ?? {};
    }
  } catch {
    /* ignore */
  }
  return {};
}

export function updateToggleLabel(button: HTMLElement, resolved: ResolvedTheme) {
  const copy = readThemeCopy();
  const aria =
    resolved === 'dark'
      ? copy.switchToLight ?? 'Switch to light mode'
      : copy.switchToDark ?? 'Switch to dark mode';
  const visible =
    resolved === 'dark' ? copy.toLight ?? 'Light' : copy.toDark ?? 'Dark';
  button.setAttribute('aria-pressed', resolved === 'light' ? 'true' : 'false');
  button.setAttribute('aria-label', aria);
  button.setAttribute('title', aria);
  button.textContent = visible;
}

export function initThemeToggle(button: HTMLElement | null) {
  if (!button) return;

  const applyAndLabel = () => {
    const resolved = applyTheme();
    updateToggleLabel(button, resolved);
  };

  applyAndLabel();

  button.addEventListener('click', () => {
    updateToggleLabel(button, toggleTheme());
  });
}
