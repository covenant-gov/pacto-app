import { describe, expect, it } from 'vitest';
import {
  formatLockShortcut,
  formatSearchShortcut,
  formatSpaceShortcut,
  matchShellShortcut,
} from './shell-shortcuts';

function key(
  keyName: string,
  mods: Partial<{ meta: boolean; ctrl: boolean; alt: boolean; shift: boolean }> = {},
) {
  return {
    key: keyName,
    metaKey: mods.meta === true,
    ctrlKey: mods.ctrl === true,
    altKey: mods.alt === true,
    shiftKey: mods.shift === true,
  };
}

describe('matchShellShortcut', () => {
  it('maps meta and ctrl digits to DMs, Squads, and Commons', () => {
    expect(matchShellShortcut(key('1', { meta: true }))).toEqual({ type: 'space', tab: 'dms' });
    expect(matchShellShortcut(key('2', { ctrl: true }))).toEqual({ type: 'space', tab: 'squads' });
    expect(matchShellShortcut(key('3', { meta: true }))).toEqual({ type: 'space', tab: 'commons' });
  });

  it('ignores plain keys and chords with shift or alt', () => {
    expect(matchShellShortcut(key('1'))).toBeNull();
    expect(matchShellShortcut(key('k'))).toBeNull();
    expect(matchShellShortcut(key('1', { meta: true, shift: true }))).toBeNull();
    expect(matchShellShortcut(key('k', { ctrl: true, alt: true }))).toBeNull();
    expect(matchShellShortcut(key('ArrowLeft', { meta: true }))).toBeNull();
  });

  it('maps search and lock', () => {
    expect(matchShellShortcut(key('k', { meta: true }))).toEqual({ type: 'command-palette' });
    expect(matchShellShortcut(key('L', { ctrl: true }))).toEqual({ type: 'lock' });
  });
});

describe('shortcut labels', () => {
  it('uses the command glyph on Apple and Ctrl elsewhere', () => {
    expect(formatSpaceShortcut('dms', true)).toBe('⌘1');
    expect(formatSpaceShortcut('squads', false)).toBe('Ctrl+2');
    expect(formatSearchShortcut(true)).toBe('⌘K');
    expect(formatLockShortcut(false)).toBe('Ctrl+L');
  });
});
