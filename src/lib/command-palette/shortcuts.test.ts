import { describe, expect, it } from 'vitest';
import { matchPaletteShortcut } from './shortcuts';
import type { ShortcutKeyEvent } from '../shell/shell-shortcuts';

function key(
  keyName: string,
  mods: Partial<{ meta: boolean; ctrl: boolean; alt: boolean; shift: boolean }> = {},
): ShortcutKeyEvent {
  return {
    key: keyName,
    metaKey: mods.meta === true,
    ctrlKey: mods.ctrl === true,
    altKey: mods.alt === true,
    shiftKey: mods.shift === true,
  };
}

describe('matchPaletteShortcut', () => {
  it('toggles the palette from anywhere, including an editable field', () => {
    expect(matchPaletteShortcut(key('k', { meta: true }), { editable: false })).toEqual({ type: 'palette' });
    expect(matchPaletteShortcut(key('K', { ctrl: true }), { editable: true })).toEqual({ type: 'palette' });
  });

  it('ignores Alt+Up inside an input and keeps it otherwise', () => {
    expect(matchPaletteShortcut(key('ArrowUp', { alt: true }), { editable: true })).toBeNull();
    expect(matchPaletteShortcut(key('ArrowDown', { alt: true }), { editable: false })).toEqual({
      type: 'conversation',
      direction: 1,
    });
    expect(matchPaletteShortcut(key('1', { meta: true }), { editable: true })).toBeNull();
    expect(matchPaletteShortcut(key('l', { meta: true }), { editable: true })).toBeNull();
  });

  it('maps space, lock, and the shortcut sheet outside text fields', () => {
    expect(matchPaletteShortcut(key('1', { meta: true }), { editable: false })).toEqual({
      type: 'space',
      tab: 'dms',
    });
    expect(matchPaletteShortcut(key('2', { ctrl: true }), { editable: false })).toEqual({
      type: 'space',
      tab: 'squads',
    });
    expect(matchPaletteShortcut(key('L', { meta: true }), { editable: false })).toEqual({ type: 'lock' });
    expect(matchPaletteShortcut(key('?'), { editable: false })).toEqual({ type: 'shortcut-sheet' });
    expect(matchPaletteShortcut(key('?'), { editable: true })).toBeNull();
  });
});
