// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { get, type Writable } from 'svelte/store';
import { getBundlerStatus, type BundlerStatusDto } from '../../lib/api/bundler';
import {
  getSetupChecklistHiddenSetting,
  setSetupChecklistHiddenSetting,
} from '../../lib/api/settings';
import {
  backupVerified,
  backupVerificationModalOpen,
  consumeBackupContinue,
} from '../../stores/backup-verification';
import { activeView } from '../../stores/navigation';
import { openSettingsSponsoredGas } from '../../stores/sensitive-export';
import { claimedUsername } from '../../stores/username';
import ProfileSetupChecklist from './ProfileSetupChecklist.svelte';

vi.mock('../../lib/api/bundler', () => ({
  getBundlerStatus: vi.fn(),
}));

vi.mock('../../lib/api/settings', async () => {
  const actual = await vi.importActual<typeof import('../../lib/api/settings')>(
    '../../lib/api/settings',
  );
  return {
    ...actual,
    getSetupChecklistHiddenSetting: vi.fn(),
    setSetupChecklistHiddenSetting: vi.fn(),
  };
});

vi.mock('../../stores/sensitive-export', () => ({
  openSettingsSponsoredGas: vi.fn(),
}));

vi.mock('../../stores/username', async () => {
  const { writable } = await import('svelte/store');
  return {
    USERNAME_NETWORK: 'sepolia',
    claimedUsername: writable<string | null>(null),
  };
});

const mockGetBundler = vi.mocked(getBundlerStatus);
const mockGetHidden = vi.mocked(getSetupChecklistHiddenSetting);
const mockSetHidden = vi.mocked(setSetupChecklistHiddenSetting);
const mockOpenKey = vi.mocked(openSettingsSponsoredGas);
const claimedStore = claimedUsername as Writable<string | null>;

const emptyBundler: BundlerStatusDto = {
  source: 'none',
  hasStoredKey: false,
  keySource: 'none',
  storedKeyLast4: null,
};

const storedBundler: BundlerStatusDto = {
  source: 'pimlico',
  hasStoredKey: true,
  keySource: 'stored',
  storedKeyLast4: '7K2Q',
};

function renderList(onOpenUsername = vi.fn()) {
  return { ...render(ProfileSetupChecklist, { props: { onOpenUsername } }), onOpenUsername };
}

beforeEach(() => {
  backupVerified.set(false);
  backupVerificationModalOpen.set(false);
  claimedStore.set(null);
  activeView.set('profile');
  mockGetBundler.mockReset();
  mockGetHidden.mockReset();
  mockSetHidden.mockReset();
  mockOpenKey.mockReset();
  mockGetBundler.mockResolvedValue(emptyBundler);
  mockGetHidden.mockResolvedValue(false);
  mockSetHidden.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  backupVerified.set(null);
  backupVerificationModalOpen.set(false);
  claimedStore.set(null);
  activeView.set('hub');
});

describe('ProfileSetupChecklist', () => {
  it('opens the backup modal from a pending backup item', async () => {
    renderList();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Back up account' })).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: 'Hide setup checklist' })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Back up account' }));
    expect(get(backupVerificationModalOpen)).toBe(true);
  });

  it('opens Settings Pimlico from Add API key', async () => {
    renderList();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add API key' })).toBeTruthy();
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Add API key' }));
    expect(mockOpenKey).toHaveBeenCalledTimes(1);
  });

  it('prompts backup first then continues to username claim', async () => {
    const { onOpenUsername } = renderList();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Claim username' })).toBeTruthy();
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Claim username' }));
    expect(onOpenUsername).not.toHaveBeenCalled();
    expect(get(backupVerificationModalOpen)).toBe(true);
    consumeBackupContinue()?.();
    expect(onOpenUsername).toHaveBeenCalledTimes(1);
  });

  it('opens username immediately when backup is already verified', async () => {
    backupVerified.set(true);
    const { onOpenUsername } = renderList();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Claim username' })).toBeTruthy();
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Claim username' }));
    expect(onOpenUsername).toHaveBeenCalledTimes(1);
    expect(get(backupVerificationModalOpen)).toBe(false);
  });

  it('collapses when complete and can hide', async () => {
    backupVerified.set(true);
    claimedStore.set('alice');
    mockGetBundler.mockResolvedValue(storedBundler);
    renderList();
    await waitFor(() => {
      expect(screen.getByText('Setup complete · 3 of 3')).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: 'Add API key' })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Show setup steps' }));
    expect(screen.getByText('pim_••••7K2Q')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Hide setup checklist' }));
    await waitFor(() => {
      expect(mockSetHidden).toHaveBeenCalledWith(true);
      expect(screen.queryByText('Setup complete · 3 of 3')).toBeNull();
    });
  });

  it('ignores stored hide while a step is pending', async () => {
    backupVerified.set(true);
    claimedStore.set('alice');
    mockGetHidden.mockResolvedValue(true);
    mockGetBundler.mockResolvedValue(emptyBundler);
    renderList();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add API key' })).toBeTruthy();
    });
    await waitFor(() => {
      expect(mockSetHidden).toHaveBeenCalledWith(false);
    });
  });
});
