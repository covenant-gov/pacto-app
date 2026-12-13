import type { TopNavTab } from '../../stores/navigation';

export type ShellShortcut =
  | { type: 'space'; tab: TopNavTab }
  | { type: 'command-palette' }
  | { type: 'lock' };

export type ShortcutKeyEvent = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
};

const SPACE_BY_DIGIT: Record<string, TopNavTab> = {
  '1': 'dms',
  '2': 'squads',
  '3': 'commons',
};

/** Meta or Ctrl, without Alt or Shift. Plain keys are ignored. */
export function matchShellShortcut(event: ShortcutKeyEvent): ShellShortcut | null {
  const mod = event.metaKey || event.ctrlKey;
  if (!mod || event.altKey || event.shiftKey) return null;
  const space = SPACE_BY_DIGIT[event.key];
  if (space) return { type: 'space', tab: space };
  const key = event.key.toLowerCase();
  if (key === 'k') return { type: 'command-palette' };
  if (key === 'l') return { type: 'lock' };
  return null;
}

export function applePlatform(platform: string | null | undefined): boolean {
  return /Mac|iPhone|iPad|iPod/i.test(platform ?? '');
}

export function formatSpaceShortcut(tab: TopNavTab, apple: boolean): string {
  const digit = tab === 'dms' ? '1' : tab === 'squads' ? '2' : '3';
  return apple ? `⌘${digit}` : `Ctrl+${digit}`;
}

export function formatSearchShortcut(apple: boolean): string {
  return apple ? '⌘K' : 'Ctrl+K';
}

export function formatLockShortcut(apple: boolean): string {
  return apple ? '⌘L' : 'Ctrl+L';
}
