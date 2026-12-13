// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/svelte';
import SensitiveExportModal from './SensitiveExportModal.svelte';
import {
  clearClipboard,
  exportSensitivePlaintext,
  exportSensitiveToClipboard,
  exportSensitiveToDownloads,
} from '../../lib/api/auth';
import { listEvmAccounts } from '../../lib/wallet/evm-accounts';

vi.mock('../../lib/api/auth', () => ({
  exportSensitiveToClipboard: vi.fn(),
  exportSensitiveToDownloads: vi.fn(),
  exportSensitivePlaintext: vi.fn(),
  clearClipboard: vi.fn(),
}));

vi.mock('../../lib/wallet/evm-accounts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/wallet/evm-accounts')>();
  return {
    ...actual,
    listEvmAccounts: vi.fn(),
  };
});

const mockedExport = vi.mocked(exportSensitiveToClipboard);
const mockedDownload = vi.mocked(exportSensitiveToDownloads);
const mockedReveal = vi.mocked(exportSensitivePlaintext);
const mockedClear = vi.mocked(clearClipboard);
const mockedList = vi.mocked(listEvmAccounts);

const evmAccount = {
  id: 'acc-1',
  scheme: 'bip44_v1',
  hdIndex: 0,
  address: '0xabc0000000000000000000000000000000abc',
  label: 'Main',
  purpose: 'advanced' as const,
  isActive: false,
  isDefaultShared: false,
  isActiveAdvanced: false,
};

beforeEach(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
  mockedExport.mockReset();
  mockedDownload.mockReset();
  mockedReveal.mockReset();
  mockedClear.mockReset();
  mockedClear.mockResolvedValue(undefined);
  mockedList.mockReset();
  mockedList.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
});

async function enterPin(pin = '123456') {
  for (let i = 0; i < pin.length; i++) {
    await fireEvent.input(screen.getByLabelText(`PIN digit ${i + 1}`), {
      target: { value: pin[i] },
    });
  }
}

function copyButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: 'Copy to clipboard' }) as HTMLButtonElement;
}

function copyNamed(name: string): HTMLButtonElement {
  return screen.getByRole('button', {
    name: `Copy ${name} to the clipboard`,
  }) as HTMLButtonElement;
}

describe('SensitiveExportModal', () => {
  it('keeps copy off until the PIN is complete and does not show the secret', () => {
    render(SensitiveExportModal, {
      props: { open: true, target: { kind: 'evm', accountId: 'acc-1' } },
    });

    expect(screen.getByRole('heading', { name: 'Export private key' })).toBeTruthy();
    expect(copyButton().disabled).toBe(true);
    expect(screen.queryByText('0xsecretprivatekey')).toBeNull();
    expect(mockedExport).not.toHaveBeenCalled();
  });

  it('copies through the backend without rendering the secret', async () => {
    mockedList.mockResolvedValueOnce([evmAccount]);
    mockedExport.mockResolvedValueOnce({
      exportType: 'evm',
      accountId: 'acc-1',
      clearedAt: 1234567890,
    });

    render(SensitiveExportModal, {
      props: { open: true, target: { kind: 'evm', accountId: 'acc-1' } },
    });
    expect(await screen.findByText('EVM account Main private key')).toBeTruthy();
    await enterPin('123456');
    expect(copyButton().disabled).toBe(false);
    await fireEvent.click(copyButton());

    await waitFor(() => expect(mockedExport).toHaveBeenCalledWith('evm', 'acc-1', '123456'));
    expect(screen.getByText('Copied to clipboard')).toBeTruthy();
    expect(screen.queryByText('0xsecretprivatekey')).toBeNull();
  });

  it('exports nsec without an account id', async () => {
    mockedExport.mockResolvedValueOnce({
      exportType: 'nostr',
      accountId: '',
      clearedAt: 1,
    });

    render(SensitiveExportModal, {
      props: { open: true, target: { kind: 'nostr' }, npub: 'npub1xyz' },
    });
    expect(screen.getByText('Nostr private key (nsec)')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
    await enterPin('654321');
    await fireEvent.click(copyButton());
    await waitFor(() => expect(mockedExport).toHaveBeenCalledWith('nostr', undefined, '654321'));
  });

  it('downloads and reveals the seed only after PIN', async () => {
    mockedDownload.mockResolvedValueOnce({ filename: 'pacto-recovery-phrase.txt' });
    mockedReveal.mockResolvedValueOnce('abandon ability able');
    mockedExport.mockResolvedValueOnce({ exportType: 'seed', accountId: '', clearedAt: 2 });

    render(SensitiveExportModal, {
      props: { open: true, target: { kind: 'seed' } },
    });
    expect(screen.getByRole('heading', { name: 'Export seed phrase' })).toBeTruthy();
    const download = screen.getByRole('button', { name: 'Download' }) as HTMLButtonElement;
    const show = screen.getByRole('button', { name: 'Show' }) as HTMLButtonElement;
    expect(download.disabled).toBe(true);
    expect(show.disabled).toBe(true);
    expect(copyButton().disabled).toBe(true);

    await enterPin('111111');
    expect(download.disabled).toBe(false);
    await fireEvent.click(download);
    await waitFor(() => expect(mockedDownload).toHaveBeenCalledWith('111111'));
    expect(screen.queryByText('abandon ability able')).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    await waitFor(() => expect(mockedReveal).toHaveBeenCalledWith('111111'));
    expect(screen.getByText('abandon ability able')).toBeTruthy();
  });

  it('does not mark export-all copy rows enabled until PIN is filled', async () => {
    render(SensitiveExportModal, { props: { open: true, target: { kind: 'all' } } });

    expect(screen.getByRole('heading', { name: 'Export all' })).toBeTruthy();
    expect(copyNamed('Nostr private key (nsec)').disabled).toBe(true);
    expect(copyNamed('Recovery seed phrase').disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Download Recovery seed phrase' }).hasAttribute('disabled')).toBe(
      true
    );
    expect(mockedExport).not.toHaveBeenCalled();

    await enterPin();
    expect(copyNamed('Nostr private key (nsec)').disabled).toBe(false);
  });

  it('copies one export-all secret per action and downloads seed only', async () => {
    mockedList.mockResolvedValueOnce([
      evmAccount,
      {
        ...evmAccount,
        id: 'acc-2',
        address: '0xBBB',
        label: '',
        scheme: 'imported_private_key',
        hdIndex: null,
      },
    ]);
    mockedExport.mockResolvedValue({ exportType: 'evm', accountId: 'acc-1', clearedAt: 1 });
    mockedDownload.mockResolvedValueOnce({ filename: 'pacto-recovery-phrase-2.txt' });

    render(SensitiveExportModal, { props: { open: true, target: { kind: 'all' } } });
    expect(await screen.findByText('EVM account Main private key')).toBeTruthy();

    await enterPin('123456');
    await fireEvent.click(copyNamed('Nostr private key (nsec)'));
    await waitFor(() => expect(mockedExport).toHaveBeenCalledTimes(1));
    expect(mockedExport).toHaveBeenCalledWith('nostr', undefined, '123456');

    await fireEvent.click(screen.getByRole('button', { name: 'Download Recovery seed phrase' }));
    await waitFor(() => expect(mockedDownload).toHaveBeenCalledWith('123456'));

    await fireEvent.click(copyNamed('EVM account Main private key'));
    await waitFor(() => expect(mockedExport).toHaveBeenCalledTimes(2));
    expect(mockedExport).toHaveBeenNthCalledWith(2, 'evm', 'acc-1', '123456');
    expect(screen.queryByRole('button', { name: 'Download EVM account Main private key' })).toBeNull();
  });

  it('explains an empty EVM export when the account is missing', async () => {
    mockedList.mockResolvedValueOnce([]);
    render(SensitiveExportModal, {
      props: { open: true, target: { kind: 'evm', accountId: 'missing' } },
    });
    expect(await screen.findByText('No account selected.')).toBeTruthy();
    expect(screen.queryByLabelText('PIN digit 1')).toBeNull();
  });
});
