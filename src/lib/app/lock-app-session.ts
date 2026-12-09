import { get, writable } from 'svelte/store';
import { t } from 'svelte-i18n';
import { showToast } from '../../stores/toast';
import { lockSession } from '../api/auth';
import { getInvokeErrorMessage } from '../utils/tauri-errors';

export const lockAppSessionBusy = writable(false);

export async function lockAppSession(): Promise<void> {
  if (get(lockAppSessionBusy)) return;
  lockAppSessionBusy.set(true);
  try {
    await lockSession();
  } catch (error: unknown) {
    showToast(getInvokeErrorMessage(error, get(t)('auth.errorLockFailed')), undefined, undefined, {
      error: true,
    });
  } finally {
    lockAppSessionBusy.set(false);
  }
}
