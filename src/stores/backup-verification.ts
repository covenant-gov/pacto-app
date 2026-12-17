import { writable, get, type Writable } from 'svelte/store';
import { getBackupVerifiedSetting, setBackupVerifiedSetting } from '../lib/api/settings';

export type BackupVerifiedState = boolean | null;

export const backupVerified: Writable<BackupVerifiedState> = writable(null);
export const backupVerificationModalOpen: Writable<boolean> = writable(false);
export const backupContinueAfterClose: Writable<(() => void) | null> = writable(null);

export async function loadBackupVerified(): Promise<void> {
  const value = await getBackupVerifiedSetting();
  backupVerified.set(value);
}

export async function markBackupVerified(value = true): Promise<void> {
  await setBackupVerifiedSetting(value);
  backupVerified.set(value);
}

export function isBackupVerified(): boolean {
  return get(backupVerified) === true;
}

export function requireBackupVerified(): boolean {
  if (isBackupVerified()) return true;
  backupVerificationModalOpen.set(true);
  return false;
}

/** Opens the backup reminder, then runs `onContinue` on close (skip or verified). */
export function promptBackupThenContinue(onContinue: () => void): void {
  if (isBackupVerified()) {
    onContinue();
    return;
  }
  backupContinueAfterClose.set(onContinue);
  backupVerificationModalOpen.set(true);
}

export function consumeBackupContinue(): (() => void) | null {
  const fn = get(backupContinueAfterClose);
  backupContinueAfterClose.set(null);
  return fn;
}
