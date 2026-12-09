import { writable } from 'svelte/store';
import type { SettingsSectionId } from '../lib/settings/settings-section-collapse';
import { openAccountSettings } from './navigation';

export type PendingSensitiveExport =
  | { kind: 'seed' }
  | { kind: 'nostr' }
  | { kind: 'evm'; accountId: string }
  | { kind: 'all' };

export const pendingSensitiveExport = writable<PendingSensitiveExport | null>(null);
export const requestedSettingsSection = writable<SettingsSectionId | null>(null);

/** Opens Settings scrolled to Security & Backup. Does not start an export. */
export function openSecurityBackupSection(): void {
  requestedSettingsSection.set('settings-security-backup');
  openAccountSettings('security');
}

export function openSecurityBackupExport(target: PendingSensitiveExport): void {
  pendingSensitiveExport.set(target);
  openSecurityBackupSection();
}
