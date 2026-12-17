// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { tick } from 'svelte';
import {
  getBundlerStatus,
  setPimlicoApiKey,
  type BundlerStatusDto,
} from '../../lib/api/bundler';
import { openExternalUrl } from '../../lib/utils/open-external';
import { openSettingsSponsoredGas } from '../../stores/sensitive-export';
import PimlicoActionGate from './PimlicoActionGate.svelte';

vi.mock('../../lib/api/bundler', async () => {
  const actual = await vi.importActual<typeof import('../../lib/api/bundler')>(
    '../../lib/api/bundler',
  );
  return {
    ...actual,
    getBundlerStatus: vi.fn(),
    setPimlicoApiKey: vi.fn(),
  };
});

vi.mock('../../lib/utils/open-external', () => ({
  openExternalUrl: vi.fn(),
}));

vi.mock('../../stores/sensitive-export', () => ({
  openSettingsSponsoredGas: vi.fn(),
}));

vi.mock('../../stores/username', () => ({
  USERNAME_NETWORK: 'sepolia',
}));

const mockGet = vi.mocked(getBundlerStatus);
const mockSet = vi.mocked(setPimlicoApiKey);
const mockOpenExternal = vi.mocked(openExternalUrl);
const mockOpenSettings = vi.mocked(openSettingsSponsoredGas);

const emptyStatus: BundlerStatusDto = {
  source: 'none',
  hasStoredKey: false,
  keySource: 'none',
  storedKeyLast4: null,
};

async function typeKey(value: string) {
  const input = await screen.findByLabelText('Pimlico API key');
  await fireEvent.input(input, { target: { value } });
  await tick();
}

function renderGate(opts?: { name?: string; open?: boolean }) {
  const onClose = vi.fn();
  const onContinue = vi.fn();
  const result = render(PimlicoActionGate, {
    props: {
      open: opts?.open ?? true,
      name: opts?.name ?? 'alice',
      onClose,
      onContinue,
    },
  });
  return { ...result, onClose, onContinue };
}

beforeEach(() => {
  mockGet.mockReset();
  mockSet.mockReset();
  mockOpenExternal.mockReset();
  mockOpenSettings.mockReset();
  mockGet.mockResolvedValue(emptyStatus);
  mockSet.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
});

describe('PimlicoActionGate', () => {
  it('opens with a key field and no Pay with ETH', async () => {
    renderGate();
    expect(await screen.findByRole('heading', { name: 'Add a Pimlico key' })).toBeTruthy();
    expect(await screen.findByLabelText('Pimlico API key')).toBeTruthy();
    expect(screen.queryByText(/Pay with ETH/i)).toBeNull();
  });

  it('saves then asks to confirm mint, and does not continue until accepted', async () => {
    const { onContinue, onClose } = renderGate({ name: 'alice' });
    await typeKey('pim_live');
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(mockSet).toHaveBeenCalledWith('pim_live');
    });
    expect(await screen.findByText('Continue to mint @alice?')).toBeTruthy();
    expect(onContinue).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not mint when confirm is declined', async () => {
    const { onContinue, onClose } = renderGate();
    await typeKey('pim_live');
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Continue to mint @alice?')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onContinue).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not mint when the gate is dismissed', async () => {
    const { onContinue, onClose } = renderGate();
    await screen.findByLabelText('Pimlico API key');
    const overlay = document.querySelector('.modal-overlay');
    expect(overlay).toBeTruthy();
    await fireEvent.click(overlay!);
    expect(onContinue).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('offers Save anyway on unreachable and confirms after that save', async () => {
    mockSet.mockRejectedValueOnce('{"code":"PIMLICO_UNREACHABLE","message":"down"}');
    const { onContinue } = renderGate();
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
    expect(await screen.findByText('Continue to mint @alice?')).toBeTruthy();
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('does not offer Save anyway for an invalid key', async () => {
    mockSet.mockRejectedValueOnce('{"code":"PIMLICO_INVALID_KEY","message":"no"}');
    renderGate();
    await typeKey('pim_bad');
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('That key is not valid.');
    });
    expect(screen.queryByRole('button', { name: 'Save anyway' })).toBeNull();
  });

  it('opens Settings without continuing', async () => {
    const { onContinue, onClose } = renderGate();
    await screen.findByLabelText('Pimlico API key');
    await fireEvent.click(screen.getByRole('button', { name: 'Open Settings' }));
    expect(mockOpenSettings).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('opens the Pimlico dashboard for a new key', async () => {
    renderGate();
    await fireEvent.click(await screen.findByRole('button', { name: 'Get a Pimlico key' }));
    expect(mockOpenExternal).toHaveBeenCalledWith('https://dashboard.pimlico.io/');
  });

  it('uses generic continue copy when there is no mint name', async () => {
    const { onContinue } = renderGate({ name: '' });
    await typeKey('pim_live');
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Continue this action?')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('shows override-blocked copy and still allows save', async () => {
    mockGet.mockResolvedValue({
      source: 'blocked_alchemy_override',
      hasStoredKey: false,
      keySource: 'override',
      storedKeyLast4: null,
    });
    renderGate();
    expect(
      await screen.findByText(
        'BUNDLER_RPC_URL points at Alchemy. Remove that override so this key is used, then restart.',
      ),
    ).toBeTruthy();
    expect(await screen.findByLabelText('Pimlico API key')).toBeTruthy();
  });
});
