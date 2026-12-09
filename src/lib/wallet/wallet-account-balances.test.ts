import { afterEach, describe, expect, it } from 'vitest';
import type { WalletSummary, WalletSummaryNetwork } from './backend-wallet';
import type { SupportedChainId } from './chains';
import { restoreLocalDevChainAvailableForTest, setLocalDevChainAvailableForTest } from './local-chain';
import {
  accountSettlementHeadline,
  combineSettlementHeadlines,
  enabledProductChains,
  partitionWalletChains,
  testChainEthRaw,
} from './wallet-account-balances';

const ONE_ETH = '1000000000000000000';
const TWO_ETH = '2000000000000000000';

function net(network: string, ethRaw: string, usdValue: number | null): WalletSummaryNetwork {
  return {
    network,
    chainId: 1,
    assets: [{ symbol: 'ETH', balanceRaw: ethRaw, balanceDecimal: '0', decimals: 18, usdValue }],
  };
}

function summary(networks: WalletSummaryNetwork[]): WalletSummary {
  return { networks, totalUsdApprox: 999, usdPricingStatus: 'complete' };
}

afterEach(() => {
  restoreLocalDevChainAvailableForTest();
});

describe('enabledProductChains', () => {
  const enabled = new Set<SupportedChainId>(['mainnet', 'arbitrum', 'sepolia', 'local']);

  it('drops local when the dev chain is hidden', () => {
    setLocalDevChainAvailableForTest(false);
    expect(partitionWalletChains(enabledProductChains(enabled))).toEqual({
      live: ['mainnet', 'arbitrum'],
      test: ['sepolia'],
    });
  });

  it('keeps local on the test side in debug builds', () => {
    setLocalDevChainAvailableForTest(true);
    expect(partitionWalletChains(enabledProductChains(enabled)).test).toEqual(['sepolia', 'local']);
  });
});

describe('accountSettlementHeadline', () => {
  it('prices settlement ETH and ignores testnet fiat and wei', () => {
    const headline = accountSettlementHeadline(
      summary([net('sepolia', TWO_ETH, 999), net('mainnet', ONE_ETH, 14.2), net('local', ONE_ETH, 50)]),
    );
    expect(headline).toEqual({ status: 'complete', fiatTotal: 14.2, ethRaw: ONE_ETH });
  });

  it('is unavailable when only test networks are present', () => {
    expect(accountSettlementHeadline(summary([net('sepolia', ONE_ETH, 4)]))).toEqual({
      status: 'unavailable',
      fiatTotal: null,
      ethRaw: null,
    });
  });

  it('reads test-chain ETH without a fiat value', () => {
    const s = summary([net('sepolia', TWO_ETH, 4), net('mainnet', ONE_ETH, 1)]);
    expect(testChainEthRaw(s, 'sepolia')).toBe(TWO_ETH);
    expect(testChainEthRaw(s, 'mainnet')).toBeNull();
  });
});

describe('combineSettlementHeadlines', () => {
  it('sums fiat and ETH across accounts', () => {
    const a = accountSettlementHeadline(summary([net('arbitrum', ONE_ETH, 10)]));
    const b = accountSettlementHeadline(summary([net('mainnet', ONE_ETH, 4.2), net('sepolia', TWO_ETH, 80)]));
    expect(combineSettlementHeadlines([a, b])).toEqual({
      status: 'complete',
      fiatTotal: 14.2,
      ethRaw: TWO_ETH,
    });
  });

  it('is partial when one account has no settlement price', () => {
    const priced = accountSettlementHeadline(summary([net('mainnet', ONE_ETH, 3)]));
    const missing = accountSettlementHeadline(null);
    expect(combineSettlementHeadlines([priced, missing]).status).toBe('partial');
  });
});
