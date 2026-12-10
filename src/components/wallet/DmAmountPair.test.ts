// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DmAmountPair from './DmAmountPair.svelte';

vi.mock('../../lib/wallet/pricing', async () => {
  const actual = await vi.importActual<typeof import('../../lib/wallet/pricing')>(
    '../../lib/wallet/pricing',
  );
  return {
    ...actual,
    getWalletUsdSpotPrices: () => new Promise(() => {}),
  };
});

afterEach(() => {
  cleanup();
});

describe('DmAmountPair', () => {
  it('stays token-first unless the home headline asks for fiat first', () => {
    const tokenFirst = render(DmAmountPair, {
      network: 'arbitrum',
      asset: 'ETH',
      amountHuman: '1.5',
    });
    const tokenRoot = tokenFirst.container.querySelector('.dm-amount-pair');
    expect(tokenRoot?.classList.contains('dm-amount-pair--fiat')).toBe(false);
    expect(tokenRoot?.firstElementChild?.classList.contains('dm-amount-token')).toBe(true);

    cleanup();

    const fiatFirst = render(DmAmountPair, {
      network: 'arbitrum',
      asset: 'ETH',
      amountHuman: '1.5',
      layout: 'fiat',
    });
    const fiatRoot = fiatFirst.container.querySelector('.dm-amount-pair');
    expect(fiatRoot?.classList.contains('dm-amount-pair--fiat')).toBe(true);
    expect(fiatRoot?.firstElementChild?.classList.contains('dm-amount-usd')).toBe(true);
    expect(fiatRoot?.querySelector('.dm-amount-token')?.textContent).toContain('ETH');
  });
});
