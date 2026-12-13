// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/svelte';

vi.mock('../../lib/wallet', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/wallet')>();
  return {
    ...actual,
    getWalletSummary: vi.fn(async () => ({ ok: false, message: 'not fetched in test' })),
    walletBuildAndSendTransaction: vi.fn(),
  };
});

vi.mock('../../lib/wallet/pricing', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/wallet/pricing')>();
  return {
    ...actual,
    getWalletUsdSpotPrices: vi.fn(async () => ({ ok: false, message: 'not fetched in test' })),
  };
});

import WalletTransferStubModal from './WalletTransferStubModal.svelte';
import { walletBuildAndSendTransaction } from '../../lib/wallet';
import { getWalletUsdSpotPrices } from '../../lib/wallet/pricing';
import { backupVerified } from '../../stores/backup-verification';
import type { WalletSendPrefillPayload } from '../../stores/app';

vi.mock('../../lib/api/wallet-peers', () => ({
  getDmPeerEvmAddress: vi.fn(async () => null),
  setDmPeerEvmAddress: vi.fn(async () => {}),
}));

vi.mock('../../lib/wallet/wallet-dm-transfer', () => ({
  finalizeWalletDmTransferAfterBroadcast: vi.fn(async () => {}),
  toastWalletBroadcastSubmitted: vi.fn(),
}));

afterEach(() => {
  cleanup();
});

function prefill(overrides: Partial<WalletSendPrefillPayload> = {}): WalletSendPrefillPayload {
  return {
    targetNpub: 'npub1peer',
    network: 'mainnet',
    asset: 'ETH',
    amount: '1.5',
    requestId: 'req-1',
    requestMessageId: 'msg-1',
    toEvmAddress: '0x1111111111111111111111111111111111111111',
    ...overrides,
  };
}

describe('WalletTransferStubModal prefill guard', () => {
  it('applies formPrefill once on open and never overwrites an edit made after it lands', async () => {
    const onClose = vi.fn();
    const { rerender } = render(WalletTransferStubModal, {
      props: {
        mode: 'send',
        npub: 'npub1peer',
        peerDisplayName: 'Peer',
        onClose,
        formPrefill: prefill(),
      },
    });

    const amountInput = screen.getByLabelText('Amount') as HTMLInputElement;
    const networkSelect = screen.getByLabelText('Network') as HTMLSelectElement;
    expect(amountInput.value).toBe('1.5');
    expect(networkSelect.value).toBe('mainnet');

    // User edits the amount after the prefill has already been applied.
    await fireEvent.input(amountInput, { target: { value: '9.99' } });
    expect(amountInput.value).toBe('9.99');

    // An unrelated re-render (same prefill request) must not re-run the guard and
    // stomp the user's edit -- this is the exact loop/overwrite risk a naive bare
    // $effect on formPrefill would introduce.
    await rerender({
      mode: 'send',
      npub: 'npub1peer',
      peerDisplayName: 'Peer (renamed)',
      onClose,
      formPrefill: prefill(),
    });

    expect(amountInput.value).toBe('9.99');
    expect(networkSelect.value).toBe('mainnet');
  });

  it('applies a new prefill (distinct request) after the previous one was cleared', async () => {
    const onClose = vi.fn();
    const { rerender } = render(WalletTransferStubModal, {
      props: {
        mode: 'send',
        npub: 'npub1peer',
        peerDisplayName: 'Peer',
        onClose,
        formPrefill: prefill(),
      },
    });

    const amountInput = screen.getByLabelText('Amount') as HTMLInputElement;
    expect(amountInput.value).toBe('1.5');

    // Prefill withdrawn (e.g. Send opened directly, no accepted request).
    await rerender({
      mode: 'send',
      npub: 'npub1peer',
      peerDisplayName: 'Peer',
      onClose,
      formPrefill: null,
    });

    // A second, distinct request arrives -- must apply since it is a new key.
    await rerender({
      mode: 'send',
      npub: 'npub1peer',
      peerDisplayName: 'Peer',
      onClose,
      formPrefill: prefill({ amount: '3', requestId: 'req-2', requestMessageId: 'msg-2' }),
    });

    expect(amountInput.value).toBe('3');
  });

  it('pays a request at the address on the request, not the saved peer address', async () => {
    backupVerified.set(true);
    const to = '0x2222222222222222222222222222222222222222';
    vi.mocked(walletBuildAndSendTransaction).mockResolvedValue({
      ok: true,
      result: { txHash: '0xabc', network: 'mainnet', chainId: 1 },
    });
    render(WalletTransferStubModal, {
      props: {
        mode: 'send',
        npub: 'npub1peer',
        peerDisplayName: 'Peer',
        onClose: vi.fn(),
        postDmPlaintext: vi.fn(async () => true),
        formPrefill: prefill({ toEvmAddress: to }),
      },
    });

    await fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    expect(walletBuildAndSendTransaction).toHaveBeenCalledWith(
      'npub1peer',
      'mainnet',
      'ETH',
      '1.5',
      undefined,
      to,
      false,
    );
  });

  it('unlocks Confirm from a request payee when peer exchange has not landed', async () => {
    backupVerified.set(true);
    const to = '0x3333333333333333333333333333333333333333';
    vi.mocked(walletBuildAndSendTransaction).mockResolvedValue({
      ok: true,
      result: { txHash: '0xdef', network: 'mainnet', chainId: 1 },
    });
    render(WalletTransferStubModal, {
      props: {
        mode: 'send',
        npub: 'npub1peer',
        peerDisplayName: 'Peer',
        onClose: vi.fn(),
        postDmPlaintext: vi.fn(async () => true),
        peerWalletReady: false,
        formPrefill: prefill({ toEvmAddress: to }),
      },
    });

    const confirm = screen.getByRole('button', { name: 'Confirm' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(false);
    expect(
      screen.queryByText('Share addresses with Peer before this payment can send.'),
    ).toBeNull();

    await fireEvent.click(confirm);

    expect(walletBuildAndSendTransaction).toHaveBeenCalledWith(
      'npub1peer',
      'mainnet',
      'ETH',
      '1.5',
      undefined,
      to,
      false,
    );
  });

  it('keeps Confirm blocked when peer exchange is missing and no request payee', async () => {
    render(WalletTransferStubModal, {
      props: {
        mode: 'send',
        npub: 'npub1peer',
        peerDisplayName: 'Peer',
        onClose: vi.fn(),
        peerWalletReady: false,
        formPrefill: prefill({ toEvmAddress: '' }),
      },
    });

    expect((screen.getByRole('button', { name: 'Confirm' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(
      screen.getByText('Share addresses with Peer before this payment can send.'),
    ).toBeTruthy();
  });

  it('clears the token amount when the dollar field is cleared or invalid', async () => {
    vi.mocked(getWalletUsdSpotPrices).mockResolvedValue({
      ok: true,
      prices: {
        ethUsd: 3500,
        usdcUsd: 1,
        usdtUsd: 1,
        source: 'chainlink',
        feedNetwork: 'ethereum-mainnet',
        fetchedAtMsEpoch: 1,
      },
    });
    render(WalletTransferStubModal, {
      props: {
        mode: 'send',
        npub: 'npub1peer',
        peerDisplayName: 'Peer',
        onClose: vi.fn(),
        peerWalletReady: true,
      },
    });
    await Promise.resolve();
    await Promise.resolve();

    const usdInput = screen.getByLabelText('Approximate amount in US dollars') as HTMLInputElement;
    const amountInput = screen.getByLabelText('Amount') as HTMLInputElement;
    const confirm = screen.getByRole('button', { name: 'Confirm' }) as HTMLButtonElement;

    await fireEvent.input(usdInput, { target: { value: '3500' } });
    expect(amountInput.value).toBe('1');
    expect(confirm.disabled).toBe(false);

    await fireEvent.input(usdInput, { target: { value: '' } });
    expect(amountInput.value).toBe('');
    expect(confirm.disabled).toBe(true);

    await fireEvent.input(usdInput, { target: { value: '3500' } });
    expect(amountInput.value).toBe('1');

    await fireEvent.input(usdInput, { target: { value: '12.5abc' } });
    expect(amountInput.value).toBe('');
    expect(confirm.disabled).toBe(true);
  });

  it('prices a sepolia amount from the mainnet spot', async () => {
    vi.mocked(getWalletUsdSpotPrices).mockClear();
    vi.mocked(getWalletUsdSpotPrices).mockResolvedValue({
      ok: false,
      message: 'not fetched in test',
    });
    render(WalletTransferStubModal, {
      props: {
        mode: 'send',
        npub: 'npub1peer',
        peerDisplayName: 'Peer',
        onClose: vi.fn(),
        formPrefill: prefill({ network: 'sepolia' }),
      },
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(getWalletUsdSpotPrices).toHaveBeenCalledWith('mainnet');
  });
});
