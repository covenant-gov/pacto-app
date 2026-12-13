import { matchShellShortcut, type ShortcutKeyEvent } from '../shell/shell-shortcuts';
import type { TopNavTab } from '../../stores/navigation';

export type PaletteShortcut =
  | { type: 'palette' }
  | { type: 'space'; tab: TopNavTab }
  | { type: 'lock' }
  | { type: 'conversation'; direction: -1 | 1 }
  | { type: 'shortcut-sheet' };

/** ⌘K always matches. Every other binding is ignored while an editable field is focused. */
export function matchPaletteShortcut(
  event: ShortcutKeyEvent,
  options: { editable: boolean },
): PaletteShortcut | null {
  const mod = event.metaKey || event.ctrlKey;
  if (mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k') {
    return { type: 'palette' };
  }
  if (options.editable) return null;

  const shell = matchShellShortcut(event);
  if (shell?.type === 'space') return { type: 'space', tab: shell.tab };
  if (shell?.type === 'lock') return { type: 'lock' };

  if (event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
    if (event.key === 'ArrowUp') return { type: 'conversation', direction: -1 };
    if (event.key === 'ArrowDown') return { type: 'conversation', direction: 1 };
  }

  if (event.key === '?' && !mod && !event.altKey) return { type: 'shortcut-sheet' };
  return null;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}
