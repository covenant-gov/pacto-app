// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { tick } from 'svelte';
import {
  clearPimlicoApiKey,
  getBundlerStatus,
  setPimlicoApiKey,
  testPimlicoApiKey,
  type BundlerStatusDto,
} from '../../lib/api/bundler';
import { settingsSponsoredGasFocusNonce } from '../../stores/sensitive-export';
import { showToast } from '../../stores/toast';
import SettingsSponsoredGas from './SettingsSponsoredGas.svelte';

vi.mock('../../lib/api/bundler', async () => {
  const actual = await vi.importActual<typeof import('../../lib/api/bundler')>(
    '../../lib/api/bundler',
  );
  return {
    ...actual,
    getBundlerStatus: vi.fn(),
    setPimlicoApiKey: vi.fn(),
    clearPimlicoApiKey: vi.fn(),
    testPimlicoApiKey: vi.fn(),
  };
});

vi.mock('../../lib/utils/open-external', () => ({
  openExternalUrl: vi.fn(),
}));

vi.mock('../../stores/toast', () => ({
  showToast: vi.fn(),
}));

vi.mock('../../stores/username', () => ({
  USERNAME_NETWORK: 'sepolia',
}));

const mockGet = vi.mocked(getBundlerStatus);
const mockSet = vi.mocked(setPimlicoApiKey);
const mockClear = vi.mocked(clearPimlicoApiKey);
const mockTest = vi.mocked(testPimlicoApiKey);
const mockToast = vi.mocked(showToast);

const emptyStatus: BundlerStatusDto = {
  source: 'none',
  hasStoredKey: false,
  keySource: 'none',
  storedKeyLast4: null,
};

const storedStatus: BundlerStatusDto = {
  source: 'pimlico',
  hasStoredKey: true,
  keySource: 'stored',
  storedKeyLast4: '7K2Q',
};

function status(overrides: Partial<BundlerStatusDto> = {}): BundlerStatusDto {
  return { ...emptyStatus, ...overrides };
}

async function typeKey(value: string) {
  const input = await screen.findByLabelText('Pimlico API key');
  await fireEvent.input(input, { target: { value } });
  await tick();
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  settingsSponsoredGasFocusNonce.set(0);
  mockGet.mockReset();
  mockSet.mockReset();
  mockClear.mockReset();
  mockTest.mockReset();
  mockToast.mockReset();
  mockGet.mockResolvedValue(emptyStatus);
  mockSet.mockResolvedValue(undefined);
  mockClear.mockResolvedValue(undefined);
  mockTest.mockResolvedValue({ result: 'ok' });
});

afterEach(() => {
  cleanup();
  settingsSponsoredGasFocusNonce.set(0);
});

describe('SettingsSponsoredGas', () => {
  it('saves a classified key', async () => {
    mockGet
      .mockResolvedValueOnce(emptyStatus)
      .mockResolvedValueOnce(storedStatus);
    render(SettingsSponsoredGas);
    await typeKey('  pim_abc123  ');
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(mockSet).toHaveBeenCalledWith('pim_abc123');
    });
    await waitFor(() => {
      expect(screen.getByText('pim_••••7K2Q')).toBeTruthy();
    });
  });

  it('shows an inline error for a pasted URL and does not save', async () => {
    render(SettingsSponsoredGas);
    await typeKey('https://api.pimlico.io/v2/11155111/rpc?apikey=x');
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Paste the API key, not a URL.');
    });
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('offers Save anyway on unreachable and retries with saveAnyway', async () => {
    mockSet.mockRejectedValueOnce('{"code":"PIMLICO_UNREACHABLE","message":"down"}');
    mockGet.mockResolvedValueOnce(emptyStatus).mockResolvedValueOnce(storedStatus);
    render(SettingsSponsoredGas);
    await typeKey('pim_live');
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Pimlico could not be reached.');
    });
    expect(screen.queryByRole('button', { name: 'Save anyway' })).toBeTruthy();
    await typeKey('pim_other');
    expect(screen.queryByRole('button', { name: 'Save anyway' })).toBeNull();
    await typeKey('pim_live');
    mockSet.mockRejectedValueOnce('{"code":"PIMLICO_UNREACHABLE","message":"down"}');
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Save anyway' })).toBeTruthy();
    });
    mockSet.mockResolvedValueOnce(undefined);
    await fireEvent.click(screen.getByRole('button', { name: 'Save anyway' }));
    await waitFor(() => {
      expect(mockSet).toHaveBeenLastCalledWith('pim_live', { saveAnyway: true });
    });
    await waitFor(() => {
      expect(screen.getByText('Saved (not checked)')).toBeTruthy();
    });
  });

  it('does not offer Save anyway for an invalid key', async () => {
    mockSet.mockRejectedValueOnce('{"code":"PIMLICO_INVALID_KEY","message":"no"}');
    render(SettingsSponsoredGas);
    await typeKey('pim_bad');
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('That key is not valid.');
    });
    expect(screen.queryByRole('button', { name: 'Save anyway' })).toBeNull();
  });

  it('masks the last 4 and supports replace and clear', async () => {
    mockGet.mockResolvedValue(storedStatus);
    render(SettingsSponsoredGas);
    await waitFor(() => {
      expect(screen.getByText('pim_••••7K2Q')).toBeTruthy();
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Replace' }));
    expect(await screen.findByLabelText('Pimlico API key')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.getByText('pim_••••7K2Q')).toBeTruthy();
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => {
      expect(mockClear).toHaveBeenCalled();
    });
  });

  it('shows operator-key copy when env is the source', async () => {
    mockGet.mockResolvedValue(
      status({ source: 'pimlico', keySource: 'env' }),
    );
    render(SettingsSponsoredGas);
    expect(await screen.findByText('Using an operator key')).toBeTruthy();
  });

  it('shows override-blocked copy and still allows saving', async () => {
    mockGet.mockResolvedValue(
      status({ source: 'blocked_alchemy_override' }),
    );
    render(SettingsSponsoredGas);
    expect(
      await screen.findByText(
        'BUNDLER_RPC_URL points at Alchemy. Remove that override so this key is used, then restart.',
      ),
    ).toBeTruthy();
    expect(await screen.findByLabelText('Pimlico API key')).toBeTruthy();
  });

  it('shows unlock copy on BUNDLER_CONFIG', async () => {
    mockSet.mockRejectedValueOnce('{"code":"BUNDLER_CONFIG","message":"Sign in"}');
    render(SettingsSponsoredGas);
    await typeKey('pim_locked');
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'Unlock the app to save a Pimlico API key.',
      );
    });
  });

  it('tests the stored key', async () => {
    mockGet.mockResolvedValue(storedStatus);
    render(SettingsSponsoredGas);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Test' })).toBeTruthy();
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Test' }));
    await waitFor(() => {
      expect(mockTest).toHaveBeenCalledWith({ network: 'sepolia' });
      expect(screen.getByText('Key works.')).toBeTruthy();
    });
  });

  it('focuses the key input after the first status read finishes', async () => {
    let resolveStatus: (value: BundlerStatusDto) => void = () => {};
    mockGet.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveStatus = resolve;
        }),
    );
    render(SettingsSponsoredGas);
    expect(await screen.findByText('Checking bundler…')).toBeTruthy();
    settingsSponsoredGasFocusNonce.set(1);
    expect(screen.queryByLabelText('Pimlico API key')).toBeNull();
    resolveStatus(storedStatus);
    const input = await screen.findByLabelText('Pimlico API key');
    await waitFor(() => {
      expect(document.activeElement).toBe(input);
    });
  });

  it('keeps the saved key when the status reload fails', async () => {
    mockGet.mockResolvedValueOnce(emptyStatus).mockRejectedValueOnce(new Error('down'));
    render(SettingsSponsoredGas);
    await typeKey('pim_live');
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.getByText('pim_••••live')).toBeTruthy();
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mockToast).toHaveBeenCalledWith('Pimlico key saved.');
  });

  it('keeps the key field when a clear cannot reload status', async () => {
    mockGet.mockResolvedValueOnce(storedStatus).mockRejectedValueOnce(new Error('down'));
    render(SettingsSponsoredGas);
    await waitFor(() => {
      expect(screen.getByText('pim_••••7K2Q')).toBeTruthy();
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(await screen.findByLabelText('Pimlico API key')).toBeTruthy();
    expect(screen.queryByText('pim_••••7K2Q')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('opens and focuses the key input when a key is already saved', async () => {
    mockGet.mockResolvedValue(storedStatus);
    render(SettingsSponsoredGas);
    await waitFor(() => {
      expect(screen.getByText('pim_••••7K2Q')).toBeTruthy();
    });
    expect(screen.queryByLabelText('Pimlico API key')).toBeNull();
    settingsSponsoredGasFocusNonce.set(1);
    const input = await screen.findByLabelText('Pimlico API key');
    await waitFor(() => {
      expect(document.activeElement).toBe(input);
    });
  });

  it('focuses the key input when the settings nonce is bumped', async () => {
    render(SettingsSponsoredGas);
    const input = await screen.findByLabelText('Pimlico API key');
    expect(document.activeElement).not.toBe(input);
    settingsSponsoredGasFocusNonce.set(1);
    await waitFor(() => {
      expect(document.activeElement).toBe(input);
    });
  });
});
