import { describe, expect, it } from 'vitest';
import type { WalletSummaryNetwork } from './backend-wallet';
import {
  amountFiatLine,
  fiatKindForAsset,
  listedNetworksAreFiatTestnet,
  settlementNetworks,
} from './fiat-display';
import { WALLET_USD_PRICE_TTL_MS, type WalletUsdSpotPrices } from './pricing';

function net(network: string): WalletSummaryNetwork {
  return {
    network,
    chainId: 1,
    assets: [{ symbol: 'ETH', balanceRaw: '0', balanceDecimal: '0', decimals: 18, usdValue: 1 }],
  };
}

const prices: WalletUsdSpotPrices = {
  ethUsd: 3500,
  usdcUsd: 1,
  usdtUsd: 1,
  source: 'chainlink',
  feedNetwork: 'ethereum-mainnet',
  fetchedAtMsEpoch: 1,
};

describe('settlementNetworks', () => {
  it('keeps mainnet and arbitrum only', () => {
    expect(settlementNetworks([net('sepolia'), net('mainnet'), net('local'), net('arbitrum')]).map((n) => n.network)).toEqual([
      'mainnet',
      'arbitrum',
    ]);
  });
});

describe('listedNetworksAreFiatTestnet', () => {
  it('is true when every listed row is sepolia or local', () => {
    expect(listedNetworksAreFiatTestnet([net('sepolia'), net('local')])).toBe(true);
  });

  it('is false when a settlement network is present or the list is empty', () => {
    expect(listedNetworksAreFiatTestnet([])).toBe(false);
    expect(listedNetworksAreFiatTestnet([net('sepolia'), net('mainnet')])).toBe(false);
  });
});

describe('fiatKindForAsset', () => {
  const now = 1_000_000;

  it('is testnet on sepolia and local', () => {
    expect(
      fiatKindForAsset({
        network: 'sepolia',
        symbol: 'ETH',
        usdValue: 12,
        fetchedAtMs: now,
        nowMs: now,
        summaryLoading: false,
      }),
    ).toBe('testnet');
    expect(
      fiatKindForAsset({
        network: 'local',
        symbol: 'ETH',
        usdValue: 12,
        fetchedAtMs: now,
        nowMs: now,
        summaryLoading: false,
      }),
    ).toBe('testnet');
  });

  it('is unpriced for tokens without a feed', () => {
    expect(
      fiatKindForAsset({
        network: 'mainnet',
        symbol: 'DAI',
        usdValue: null,
        fetchedAtMs: now,
        nowMs: now,
        summaryLoading: false,
      }),
    ).toBe('unpriced');
  });

  it('is zero for a priced settlement asset at $0', () => {
    expect(
      fiatKindForAsset({
        network: 'mainnet',
        symbol: 'ETH',
        usdValue: 0,
        fetchedAtMs: now,
        nowMs: now,
        summaryLoading: false,
      }),
    ).toBe('zero');
  });

  it('is value when the snapshot is within TTL', () => {
    expect(
      fiatKindForAsset({
        network: 'arbitrum',
        symbol: 'USDC',
        usdValue: 14.2,
        fetchedAtMs: now - WALLET_USD_PRICE_TTL_MS,
        nowMs: now,
        summaryLoading: false,
      }),
    ).toBe('value');
  });

  it('is stale when the snapshot is older than TTL', () => {
    expect(
      fiatKindForAsset({
        network: 'mainnet',
        symbol: 'ETH',
        usdValue: 14.2,
        fetchedAtMs: now - WALLET_USD_PRICE_TTL_MS - 1,
        nowMs: now,
        summaryLoading: false,
      }),
    ).toBe('stale');
  });

  it('is loading then unavailable when usdValue is missing', () => {
    const base = {
      network: 'mainnet',
      symbol: 'ETH',
      usdValue: null,
      fetchedAtMs: null,
      nowMs: now,
    };
    expect(fiatKindForAsset({ ...base, summaryLoading: true })).toBe('loading');
    expect(fiatKindForAsset({ ...base, summaryLoading: false })).toBe('unavailable');
  });
});

describe('amountFiatLine', () => {
  it('is testnet on sepolia without needing prices', () => {
    expect(
      amountFiatLine({
        network: 'sepolia',
        assetCode: 'ETH',
        amountDecimal: '1',
        amountValid: true,
        pricesResult: null,
      }),
    ).toEqual({ kind: 'testnet' });
  });

  it('is unpriced for DAI once an amount is valid', () => {
    expect(
      amountFiatLine({
        network: 'mainnet',
        assetCode: 'DAI',
        amountDecimal: '1',
        amountValid: true,
        pricesResult: { ok: true, prices },
      }),
    ).toEqual({ kind: 'unpriced' });
  });

  it('converts a valid ETH amount', () => {
    expect(
      amountFiatLine({
        network: 'mainnet',
        assetCode: 'ETH',
        amountDecimal: '2',
        amountValid: true,
        pricesResult: { ok: true, prices },
      }),
    ).toEqual({ kind: 'value', usd: 7000 });
  });

  it('is loading while prices are in flight', () => {
    expect(
      amountFiatLine({
        network: 'mainnet',
        assetCode: 'ETH',
        amountDecimal: '1',
        amountValid: true,
        pricesResult: null,
      }),
    ).toEqual({ kind: 'loading' });
  });
});
