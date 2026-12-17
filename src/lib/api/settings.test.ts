import { describe, it, expect, vi, beforeEach } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import {
  getBackupVerifiedSetting,
  getSetupChecklistHiddenSetting,
  setBackupVerifiedSetting,
  setSetupChecklistHiddenSetting,
} from './settings';

vi.mock('@tauri-apps/api/core');

const mockedInvoke = vi.mocked(invoke);

beforeEach(() => {
  mockedInvoke.mockReset();
});

describe('backup verified setting', () => {
  it('reads true from get_sql_setting', async () => {
    mockedInvoke.mockResolvedValueOnce('true');
    await expect(getBackupVerifiedSetting()).resolves.toBe(true);
    expect(mockedInvoke).toHaveBeenCalledWith('get_sql_setting', { key: 'backup_verified' });
  });

  it('writes true/false', async () => {
    mockedInvoke.mockResolvedValue(undefined);
    await setBackupVerifiedSetting(true);
    expect(mockedInvoke).toHaveBeenCalledWith('set_sql_setting', {
      key: 'backup_verified',
      value: 'true',
    });
  });
});

describe('setup checklist hidden setting', () => {
  it('reads true from get_sql_setting', async () => {
    mockedInvoke.mockResolvedValueOnce('true');
    await expect(getSetupChecklistHiddenSetting()).resolves.toBe(true);
    expect(mockedInvoke).toHaveBeenCalledWith('get_sql_setting', {
      key: 'setup_checklist_hidden',
    });
  });

  it('treats missing or failed reads as false', async () => {
    mockedInvoke.mockResolvedValueOnce(null);
    await expect(getSetupChecklistHiddenSetting()).resolves.toBe(false);
    mockedInvoke.mockRejectedValueOnce(new Error('no account'));
    await expect(getSetupChecklistHiddenSetting()).resolves.toBe(false);
  });

  it('writes true/false independently of backup_verified', async () => {
    mockedInvoke.mockResolvedValue(undefined);
    await setSetupChecklistHiddenSetting(true);
    expect(mockedInvoke).toHaveBeenCalledWith('set_sql_setting', {
      key: 'setup_checklist_hidden',
      value: 'true',
    });
    await setSetupChecklistHiddenSetting(false);
    expect(mockedInvoke).toHaveBeenCalledWith('set_sql_setting', {
      key: 'setup_checklist_hidden',
      value: 'false',
    });
  });
});
