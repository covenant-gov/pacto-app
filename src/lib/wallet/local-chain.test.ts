import { afterEach, describe, expect, it } from 'vitest';
import {
  productWalletChainIds,
  restoreLocalDevChainAvailableForTest,
  setLocalDevChainAvailableForTest,
} from './local-chain';

const ALL = ['mainnet', 'arbitrum', 'sepolia', 'local'] as const;

afterEach(() => {
  restoreLocalDevChainAvailableForTest();
});

describe('productWalletChainIds', () => {
  it('keeps local in debug builds', () => {
    setLocalDevChainAvailableForTest(true);
    expect(productWalletChainIds(ALL)).toEqual(['mainnet', 'arbitrum', 'sepolia', 'local']);
  });

  it('drops local in release builds', () => {
    setLocalDevChainAvailableForTest(false);
    expect(productWalletChainIds(ALL)).toEqual(['mainnet', 'arbitrum', 'sepolia']);
  });
});
