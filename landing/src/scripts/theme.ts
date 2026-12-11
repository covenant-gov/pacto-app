const STORAGE_KEY = 'pacto_landing_theme';
const THEME_COLOR = '#0A0E10';
const OVERSCROLL_TOP = '#0E1418';
const OVERSCROLL_BOTTOM = '#0A0E10';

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

export function syncThemeColor() {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_COLOR);
}

/** Root bg is what rubber-band overscroll paints; match night bands at top and footer at bottom. */
export function syncOverscrollBackground() {
  const root = document.documentElement;
  const maxScroll = Math.max(0, root.scrollHeight - window.innerHeight);
  const nearBottom = maxScroll > 0 && window.scrollY >= maxScroll - 8;
  root.style.backgroundColor = nearBottom ? OVERSCROLL_BOTTOM : OVERSCROLL_TOP;
}

export function applyTheme(preference: ThemePreference = readPreference()): ResolvedTheme {
  const resolved = resolveTheme(preference);
  const root = document.documentElement;
  root.dataset.mode = resolved;
  delete root.dataset.theme;
  root.style.colorScheme = resolved;
  syncThemeColor();
  syncOverscrollBackground();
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
  const next = themeChoiceFromHit('chrome', resolveTheme());
  if (!next) return resolveTheme();
  writePreference(next);
  return applyTheme(next);
}

export type ThemeSegmentHit = 'light' | 'dark' | 'chrome';

/** Active icon is a no-op. The other icon selects that mode. Button chrome toggles. */
export function themeChoiceFromHit(
  hit: ThemeSegmentHit,
  resolved: ResolvedTheme
): ResolvedTheme | null {
  if (hit === 'light') return resolved === 'light' ? null : 'light';
  if (hit === 'dark') return resolved === 'dark' ? null : 'dark';
  return resolved === 'dark' ? 'light' : 'dark';
}

export function updateToggleLabel(button: HTMLElement, resolved: ResolvedTheme) {
  let label = resolved === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  try {
    const el = document.getElementById('pacto-landing-ui');
    if (el?.textContent) {
      const ui = JSON.parse(el.textContent) as {
        theme?: { switchToDark?: string; switchToLight?: string };
      };
      if (ui.theme?.switchToDark && ui.theme?.switchToLight) {
        label = resolved === 'dark' ? ui.theme.switchToLight : ui.theme.switchToDark;
      }
    }
  } catch {
    /* ignore */
  }
  button.setAttribute('aria-label', label);
  button.setAttribute('title', label);
}

export function initThemeToggle(button: HTMLElement | null) {
  if (!button) return;

  const applyAndLabel = () => {
    const resolved = applyTheme();
    updateToggleLabel(button, resolved);
  };

  applyAndLabel();

  button.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const hit: ThemeSegmentHit = target.closest('.ts-dark')
      ? 'dark'
      : target.closest('.ts-light')
        ? 'light'
        : 'chrome';
    const choice = themeChoiceFromHit(hit, resolveTheme());
    if (!choice) return;
    writePreference(choice);
    updateToggleLabel(button, applyTheme(choice));
  });
}

export function initOverscrollBackground() {
  syncOverscrollBackground();
  window.addEventListener('scroll', syncOverscrollBackground, { passive: true });
  window.addEventListener('resize', syncOverscrollBackground);
}
