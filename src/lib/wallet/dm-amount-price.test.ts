import { describe, expect, it } from 'vitest';
import {
  approxUsdToTokenAmount,
  dmAmountPriceFeed,
  dmAmountUsesMainnetSpot,
  dmHeadlineAsset,
} from './dm-amount-price';
import type { WalletUsdSpotPrices } from './pricing';

const prices: WalletUsdSpotPrices = {
  ethUsd: 3500,
  usdcUsd: 1,
  usdtUsd: 0.99,
  source: 'chainlink',
  feedNetwork: 'ethereum-mainnet',
  fetchedAtMsEpoch: 1,
};

describe('dmAmountPriceFeed', () => {
  it('maps sepolia onto the mainnet book and leaves local unpriced', () => {
    expect(dmAmountPriceFeed('mainnet')).toBe('mainnet');
    expect(dmAmountPriceFeed('sepolia')).toBe('mainnet');
    expect(dmAmountPriceFeed('SEPOLIA')).toBe('mainnet');
    expect(dmAmountPriceFeed('arbitrum')).toBe('arbitrum');
    expect(dmAmountPriceFeed('local')).toBeNull();
    expect(dmAmountPriceFeed('anvil')).toBeNull();
    expect(dmAmountPriceFeed('')).toBeNull();
  });

  it('flags only sepolia as a mainnet spot stand-in', () => {
    expect(dmAmountUsesMainnetSpot('sepolia')).toBe(true);
    expect(dmAmountUsesMainnetSpot('mainnet')).toBe(false);
    expect(dmAmountUsesMainnetSpot('local')).toBe(false);
  });
});

describe('approxUsdToTokenAmount', () => {
  it('converts USD into the token amount that will be signed', () => {
    expect(approxUsdToTokenAmount('3500', 'ETH', prices, 18)).toBe('1');
    expect(approxUsdToTokenAmount('14.20', 'ETH', prices, 18)).toBe('0.00405714');
    expect(approxUsdToTokenAmount('$1,400.00', 'WETH', prices, 18)).toBe('0.4');
    expect(approxUsdToTokenAmount('100', 'USDC', prices, 6)).toBe('100');
    expect(approxUsdToTokenAmount('99', 'USDT', prices, 6)).toBe('100');
    expect(approxUsdToTokenAmount('0', 'ETH', prices, 18)).toBe('0');
  });

  it('returns null for blank, negative, or unpriced input', () => {
    expect(approxUsdToTokenAmount('', 'ETH', prices, 18)).toBeNull();
    expect(approxUsdToTokenAmount('  ', 'ETH', prices, 18)).toBeNull();
    expect(approxUsdToTokenAmount('-1', 'ETH', prices, 18)).toBeNull();
    expect(approxUsdToTokenAmount('10', 'DAI', prices, 18)).toBeNull();
    expect(approxUsdToTokenAmount('10', 'ETH', { ...prices, ethUsd: 0 }, 18)).toBeNull();
  });

  it('rejects trailing text and non-plain decimals', () => {
    expect(approxUsdToTokenAmount('12.5abc', 'ETH', prices, 18)).toBeNull();
    expect(approxUsdToTokenAmount('1e3', 'ETH', prices, 18)).toBeNull();
    expect(approxUsdToTokenAmount('10 usd', 'USDC', prices, 6)).toBeNull();
  });

  it('caps conversion to the token decimals', () => {
    expect(approxUsdToTokenAmount('$0.1234567', 'USDC', prices, 6)).toBe('0.123457');
    expect(approxUsdToTokenAmount('0.1234567', 'USDC', prices, 6)).toBe('0.123457');
    expect(approxUsdToTokenAmount('1', 'USDC', prices, 6)?.split('.')[1]?.length ?? 0).toBeLessThanOrEqual(
      6,
    );
  });

  it('returns null for invalid decimals', () => {
    expect(approxUsdToTokenAmount('10', 'ETH', prices, 1.5)).toBeNull();
    expect(approxUsdToTokenAmount('10', 'ETH', prices, -1)).toBeNull();
    expect(approxUsdToTokenAmount('10', 'ETH', prices, 256)).toBeNull();
  });
});

describe('dmHeadlineAsset', () => {
  it('prefers ETH, then the first asset', () => {
    expect(
      dmHeadlineAsset([
        {
          network: 'sepolia',
          assets: [
            { symbol: 'USDC', balanceRaw: '1', decimals: 6, balanceDecimal: '1' },
            { symbol: 'ETH', balanceRaw: '2', decimals: 18, balanceDecimal: '2' },
          ],
        },
      ]),
    ).toMatchObject({ network: 'sepolia', symbol: 'ETH', balanceDecimal: '2' });

    expect(
      dmHeadlineAsset([
        {
          network: 'arbitrum',
          assets: [{ symbol: 'USDC', balanceRaw: '5', decimals: 6, balanceDecimal: '5' }],
        },
      ]),
    ).toMatchObject({ symbol: 'USDC' });

    expect(dmHeadlineAsset([])).toBeNull();
  });
});
