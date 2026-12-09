import { describe, it, expect, beforeEach } from 'vitest';
import { get } from 'svelte/store';
import { activeView, accountDestination } from './navigation';
import {
  openSecurityBackupExport,
  pendingSensitiveExport,
  requestedSettingsSection,
} from './sensitive-export';

describe('sensitive-export store', () => {
  beforeEach(() => {
    pendingSensitiveExport.set(null);
    requestedSettingsSection.set(null);
    activeView.set('hub');
    accountDestination.set(null);
  });

  it('opens the Security & Backup destination with the target', () => {
    openSecurityBackupExport({ kind: 'nostr' });
    expect(get(pendingSensitiveExport)).toEqual({ kind: 'nostr' });
    expect(get(requestedSettingsSection)).toBe('settings-security-backup');
    expect(get(activeView)).toBe('settings');
    expect(get(accountDestination)).toBe('security');
  });

  it('deep-links an EVM account id', () => {
    openSecurityBackupExport({ kind: 'evm', accountId: 'acc-1' });
    expect(get(pendingSensitiveExport)).toEqual({ kind: 'evm', accountId: 'acc-1' });
  });
});
