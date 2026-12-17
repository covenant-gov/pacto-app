import { describe, it, expect, beforeEach } from 'vitest';
import { get } from 'svelte/store';
import { activeView, accountDestination } from './navigation';
import {
  openSecurityBackupSection,
  openSettingsSponsoredGas,
  requestedSettingsSection,
  settingsSponsoredGasFocusNonce,
} from './sensitive-export';

describe('sensitive-export store', () => {
  beforeEach(() => {
    requestedSettingsSection.set(null);
    settingsSponsoredGasFocusNonce.set(0);
    activeView.set('hub');
    accountDestination.set(null);
  });

  it('opens the Security & Backup destination without a settings-section scroll target', () => {
    openSecurityBackupSection();
    expect(get(requestedSettingsSection)).toBeNull();
    expect(get(activeView)).toBe('settings');
    expect(get(accountDestination)).toBe('security');
  });

  it('opens Settings EVM and bumps the Pimlico field focus nonce', () => {
    openSettingsSponsoredGas();
    expect(get(activeView)).toBe('settings');
    expect(get(accountDestination)).toBe('settings');
    expect(get(requestedSettingsSection)).toBe('settings-evm');
    expect(get(settingsSponsoredGasFocusNonce)).toBe(1);
    openSettingsSponsoredGas();
    expect(get(settingsSponsoredGasFocusNonce)).toBe(2);
  });
});
