import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';

vi.mock('../../stores/toast', () => ({
  showToast: vi.fn(),
}));

vi.mock('../wallet/backend-wallet', () => ({
  walletWaitForTransaction: vi.fn(),
  parseWalletOpError: vi.fn((raw: string) => {
    try {
      const j = JSON.parse(raw) as { code?: string; message?: string };
      if (j?.code || j?.message) return j;
    } catch {
      /* plain string */
    }
    return null;
  }),
}));

vi.mock('../utils/tauri-errors', () => ({
  getInvokeErrorMessage: vi.fn((e: unknown, fallback: string) =>
    e instanceof Error ? e.message : fallback,
  ),
}));

vi.mock('../wallet/assets', () => ({
  getExplorerTxUrl: vi.fn(() => null),
  explorerTxVerifyLabel: vi.fn(() => 'Verify on block explorer'),
}));

import { showToast } from '../../stores/toast';
import { walletWaitForTransaction } from '../wallet/backend-wallet';
import { getExplorerTxUrl, explorerTxVerifyLabel } from '../wallet/assets';
import { clearOnChainJobs, pendingOnChainJobs } from '../../stores/pending-on-chain';
import {
  explorerExternalLink,
  runOnChainInBackground,
  toastOnChainSubmitted,
  toastOnChainConfirmed,
  waitForOnChainConfirmationInBackground,
} from './on-chain-background';

describe('toastOnChainSubmitted / toastOnChainConfirmed', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('attaches verify externalLink when explorer URL exists', () => {
    vi.mocked(getExplorerTxUrl).mockReturnValueOnce('https://sepolia.etherscan.io/tx/0xabc');
    vi.mocked(explorerTxVerifyLabel).mockReturnValueOnce('Verify on sepolia.etherscan.io');
    toastOnChainSubmitted('sepolia', '0xabcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789', 'Send');
    expect(showToast).toHaveBeenCalledWith(
      expect.any(String),
      undefined,
      undefined,
      {
        externalLink: {
          href: 'https://sepolia.etherscan.io/tx/0xabc',
          label: 'Verify on sepolia.etherscan.io',
        },
      },
    );
  });

  it('omits externalLink when the chain is unknown', () => {
    expect(explorerExternalLink('not-a-chain', `0x${'ab'.repeat(32)}`)).toBeUndefined();
    expect(getExplorerTxUrl).not.toHaveBeenCalled();
  });

  it('omits externalLink when explorer URL is missing', () => {
    vi.mocked(getExplorerTxUrl).mockReturnValueOnce(null);
    toastOnChainConfirmed('local', '0xabc', 'Send');
    expect(showToast).toHaveBeenCalledWith(expect.any(String), undefined, undefined, {
      externalLink: undefined,
    });
  });
});

describe('runOnChainInBackground', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearOnChainJobs();
  });

  it('shows started toast and calls onSuccess', async () => {
    const onSuccess = vi.fn();
    runOnChainInBackground({
      startedToast: 'started',
      job: async () => 42,
      onSuccess,
    });
    expect(showToast).toHaveBeenCalledWith('started');
    await vi.waitFor(() => expect(onSuccess).toHaveBeenCalledWith(42));
  });

  it('registers a chip job when jobLabel is set', async () => {
    runOnChainInBackground({
      jobLabel: 'Request add',
      parentId: 'p1',
      job: async () => ({ txHash: '0xabc' }),
    });
    expect(get(pendingOnChainJobs)).toEqual([
      expect.objectContaining({ label: 'Request add', parentId: 'p1', status: 'pending' }),
    ]);
    await vi.waitFor(() =>
      expect(get(pendingOnChainJobs)[0]).toMatchObject({ status: 'confirmed', txHash: '0xabc' }),
    );
  });

  it('stamps a nested gov factory hash on the chip', async () => {
    runOnChainInBackground({
      jobLabel: 'Deploy gov',
      parentId: 'p1',
      chainId: 'sepolia',
      job: async () => ({
        govResult: { txHash: '0xgov' },
        sponsorResult: { txHash: '0xsponsor' },
      }),
    });
    await vi.waitFor(() =>
      expect(get(pendingOnChainJobs)[0]).toMatchObject({
        status: 'confirmed',
        txHash: '0xgov',
      }),
    );
  });

  it('stamps a nested sponsor hash when gov is absent', async () => {
    runOnChainInBackground({
      jobLabel: 'Deploy sponsor',
      parentId: 'p1',
      job: async () => ({ sponsorResult: { txHash: '0xsponsor' } }),
    });
    await vi.waitFor(() =>
      expect(get(pendingOnChainJobs)[0]).toMatchObject({
        status: 'confirmed',
        txHash: '0xsponsor',
      }),
    );
  });

  it('stamps a nested Safe deploy hash from out.result', async () => {
    runOnChainInBackground({
      jobLabel: 'Deploy Safe',
      parentId: 'p1',
      job: async () => ({ out: { result: { txHash: '0xsafe' } }, label: 'Treasury', entryId: 'de-1' }),
    });
    await vi.waitFor(() =>
      expect(get(pendingOnChainJobs)[0]).toMatchObject({
        status: 'confirmed',
        txHash: '0xsafe',
      }),
    );
  });

  it('surfaces onError and error toast on failure', async () => {
    const onError = vi.fn();
    runOnChainInBackground({
      job: async () => {
        throw new Error('boom');
      },
      onError,
    });
    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith('boom', expect.any(Error)));
    expect(showToast).toHaveBeenCalledWith('boom', undefined, undefined, { error: true });
  });

  it('keeps SEND_FAILED detail instead of a generic governance revert', async () => {
    const onError = vi.fn();
    runOnChainInBackground({
      job: async () => {
        throw new Error('{"code":"SEND_FAILED","message":"nonce too low"}');
      },
      onError,
    });
    await vi.waitFor(() => expect(onError).toHaveBeenCalled());
    const msg = String(onError.mock.calls[0]?.[0] ?? '');
    expect(msg).toMatch(/nonce too low/i);
    expect(msg).not.toMatch(/could not complete on-chain/i);
  });

  it('maps PAYMASTER_DEPOSIT_LOW to member-facing copy', async () => {
    const onError = vi.fn();
    runOnChainInBackground({
      job: async () => {
        throw new Error(
          '{"code":"PAYMASTER_DEPOSIT_LOW","message":"shared paymaster EntryPoint deposit (1 wei) is below maxCost"}',
        );
      },
      onError,
    });
    await vi.waitFor(() => expect(onError).toHaveBeenCalled());
    const msg = String(onError.mock.calls[0]?.[0] ?? '');
    expect(msg).not.toMatch(/EntryPoint deposit|maxCost|wei/i);
    expect(msg.toLowerCase()).toMatch(/global sponsor|paymasterdepositlow|transaction failed/);
  });

  it('skips default error toast when onError handles it', async () => {
    runOnChainInBackground({
      jobLabel: 'Execute',
      job: async () => {
        throw new Error('boom');
      },
      onError: () => true,
    });
    await vi.waitFor(() => expect(get(pendingOnChainJobs)[0]?.status).toBe('failed'));
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('waitForOnChainConfirmationInBackground', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearOnChainJobs();
  });

  it('calls onConfirmed when wait succeeds and settles the chip', async () => {
    vi.mocked(walletWaitForTransaction).mockResolvedValueOnce({
      ok: true,
      result: { network: 'sepolia', txHash: '0xabc' },
    } as never);
    const onConfirmed = vi.fn();
    waitForOnChainConfirmationInBackground('sepolia', '0xabc', { onConfirmed, subject: 'Send' });
    expect(get(pendingOnChainJobs)[0]).toMatchObject({
      label: 'Send',
      status: 'pending',
      txHash: '0xabc',
      chainId: 'sepolia',
    });
    await vi.waitFor(() => expect(onConfirmed).toHaveBeenCalled());
    expect(get(pendingOnChainJobs)[0]).toMatchObject({ status: 'confirmed', txHash: '0xabc' });
  });

  it('calls onFailed and error toast when wait fails without RECEIPT_TIMEOUT', async () => {
    vi.mocked(walletWaitForTransaction).mockResolvedValueOnce({
      ok: false,
      message: 'failed',
      parsed: { code: 'SEND_FAILED', message: 'failed' },
    } as never);
    const onFailed = vi.fn();
    waitForOnChainConfirmationInBackground('sepolia', '0xabc', { onFailed });
    await vi.waitFor(() => expect(onFailed).toHaveBeenCalledWith('failed'));
    expect(showToast).toHaveBeenCalledWith('failed', undefined, undefined, { error: true });
    expect(get(pendingOnChainJobs)[0]?.status).toBe('failed');
  });

  it('suppresses RECEIPT_TIMEOUT: no onFailed, no error toast, chip stays pending', async () => {
    vi.mocked(walletWaitForTransaction).mockResolvedValueOnce({
      ok: false,
      message: 'receipt not available before timeout',
      parsed: { code: 'RECEIPT_TIMEOUT', message: 'receipt not available before timeout' },
    } as never);
    const onConfirmed = vi.fn();
    const onFailed = vi.fn();
    waitForOnChainConfirmationInBackground('sepolia', '0xabc', { onConfirmed, onFailed });
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(onFailed).not.toHaveBeenCalled();
    expect(onConfirmed).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
    expect(get(pendingOnChainJobs)[0]?.status).toBe('pending');
  });
});
