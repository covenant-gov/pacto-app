import { writable } from 'svelte/store';
import { persistenceKey } from '../../stores/persistence-context';

export const PACTO_COMMONS_NEWCOMER_PICKER_PREFIX = 'pacto_commons_newcomer_picker_v1';

/** Bumps when the picker is dismissed so the explorer hides it without a remount. */
export const newcomerPickerRevision = writable(0);

export function isNewcomerPickerDismissed(): boolean {
  if (typeof localStorage === 'undefined') return false;
  const key = persistenceKey(PACTO_COMMONS_NEWCOMER_PICKER_PREFIX);
  if (!key) return false;
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

export function dismissNewcomerPicker(): void {
  if (typeof localStorage === 'undefined') return;
  const key = persistenceKey(PACTO_COMMONS_NEWCOMER_PICKER_PREFIX);
  if (!key) return;
  try {
    localStorage.setItem(key, '1');
  } catch {
    // In-memory revision still hides the picker for this session.
  }
  newcomerPickerRevision.update((n) => n + 1);
}

export function shouldShowNewcomerPicker(input: {
  squadCount: number;
  dmCount: number;
  everBroadcast: boolean;
  dismissed: boolean;
  hydrated: boolean;
}): boolean {
  if (!input.hydrated || input.dismissed || input.everBroadcast) return false;
  if (input.squadCount > 0 || input.dmCount > 0) return false;
  return true;
}
