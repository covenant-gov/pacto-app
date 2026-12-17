import { writable } from 'svelte/store';
import type { SettingsSectionId } from '../lib/settings/settings-section-collapse';
import { openAccountSettings } from './navigation';

export type PendingSensitiveExport =
  | { kind: 'seed' }
  | { kind: 'nostr' }
  | { kind: 'evm'; accountId: string }
  | { kind: 'all' };

export const requestedSettingsSection = writable<SettingsSectionId | null>(null);

/** Bumped to scroll Settings → EVM to the Pimlico key field. */
export const settingsSponsoredGasFocusNonce = writable(0);

/** Opens the Security & Backup page. Does not start an export. */
export function openSecurityBackupSection(): void {
  openAccountSettings('security');
}

/** Opens Settings → EVM and focuses the Pimlico key field. */
export function openSettingsSponsoredGas(): void {
  openAccountSettings();
  requestedSettingsSection.set('settings-evm');
  settingsSponsoredGasFocusNonce.update((n) => n + 1);
}
