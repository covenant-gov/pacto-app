import { describe, it, expect, beforeEach } from 'vitest';
import { get } from 'svelte/store';
import { activeView, accountDestination } from './navigation';
import { openSecurityBackupSection, requestedSettingsSection } from './sensitive-export';

describe('sensitive-export store', () => {
  beforeEach(() => {
    requestedSettingsSection.set(null);
    activeView.set('hub');
    accountDestination.set(null);
  });

  it('opens the Security & Backup destination without a settings-section scroll target', () => {
    openSecurityBackupSection();
    expect(get(requestedSettingsSection)).toBeNull();
    expect(get(activeView)).toBe('settings');
    expect(get(accountDestination)).toBe('security');
  });
});
