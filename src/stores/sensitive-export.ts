import { writable } from 'svelte/store';
import type { SettingsSectionId } from '../lib/settings/settings-section-collapse';
import { openAccountSettings } from './navigation';

export type PendingSensitiveExport =
  | { kind: 'seed' }
  | { kind: 'nostr' }
  | { kind: 'evm'; accountId: string }
  | { kind: 'all' };

export const requestedSettingsSection = writable<SettingsSectionId | null>(null);

/** Opens the Security & Backup page. Does not start an export. */
export function openSecurityBackupSection(): void {
  openAccountSettings('security');
}
