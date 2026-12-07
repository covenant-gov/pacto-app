import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  loadWalletEnabledChains,
  saveWalletEnabledChains,
  defaultWalletEnabledChains,
  migrateEnabledChainsV1,
  WALLET_UI_ENABLED_CHAINS_PREFIX,
} from './wallet-ui-prefs';
import {
  restoreLocalDevChainAvailableForTest,
  setLocalDevChainAvailableForTest,
} from './local-chain';
import type { SupportedChainId } from './chains';

describe('wallet-ui-prefs', () => {
  const npub = 'npub1testwalletprefsxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';

  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    restoreLocalDevChainAvailableForTest();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() {
        return store.size;
      },
    } as Storage;
  });

  afterEach(() => {
    restoreLocalDevChainAvailableForTest();
    delete (globalThis as unknown as { localStorage?: Storage }).localStorage;
  });

  it('defaults to Sepolia and Arbitrum in every build', () => {
    setLocalDevChainAvailableForTest(false);
    expect(defaultWalletEnabledChains()).toEqual(['sepolia', 'arbitrum']);
    setLocalDevChainAvailableForTest(true);
    expect(defaultWalletEnabledChains()).toEqual(['sepolia', 'arbitrum']);
  });

  it('replaces the old automatic defaults and strips Anvil', () => {
    expect(migrateEnabledChainsV1(['sepolia', 'local'])).toEqual(['sepolia', 'arbitrum']);
    expect(migrateEnabledChainsV1(['arbitrum'])).toEqual(['sepolia', 'arbitrum']);
    expect(migrateEnabledChainsV1(['mainnet', 'local'])).toEqual(['mainnet']);
    expect(migrateEnabledChainsV1(['local'])).toEqual(['sepolia', 'arbitrum']);
  });

  it('round-trips enabled subset', () => {
    const subset: SupportedChainId[] = ['sepolia', 'mainnet'];
    saveWalletEnabledChains(npub, subset);
    expect(loadWalletEnabledChains(npub)).toEqual(subset);
  });

  it('drops unknown chain ids', () => {
    localStorage.setItem(
      `${WALLET_UI_ENABLED_CHAINS_PREFIX}_${npub}`,
      JSON.stringify({ v: 1, chains: ['sepolia', 'fakechain'] })
    );
    expect(loadWalletEnabledChains(npub)).toEqual(['sepolia']);
  });

  it('migrates a version-1 dev default to Sepolia and Arbitrum', () => {
    localStorage.setItem(
      `${WALLET_UI_ENABLED_CHAINS_PREFIX}_${npub}`,
      JSON.stringify({ v: 1, chains: ['sepolia', 'local'] })
    );
    expect(loadWalletEnabledChains(npub)).toEqual(['sepolia', 'arbitrum']);
    expect(JSON.parse(localStorage.getItem(`${WALLET_UI_ENABLED_CHAINS_PREFIX}_${npub}`) ?? '').v).toBe(2);
  });

  it('keeps Anvil when it was saved on the current version in a debug build', () => {
    setLocalDevChainAvailableForTest(true);
    saveWalletEnabledChains(npub, ['sepolia', 'local']);
    expect(loadWalletEnabledChains(npub)).toEqual(['sepolia', 'local']);
  });

  it('strips a persisted local entry in a release build and rewrites storage', () => {
    setLocalDevChainAvailableForTest(false);
    localStorage.setItem(
      `${WALLET_UI_ENABLED_CHAINS_PREFIX}_${npub}`,
      JSON.stringify({ v: 2, chains: ['sepolia', 'local'] })
    );
    expect(loadWalletEnabledChains(npub)).toEqual(['sepolia']);
    expect(JSON.parse(localStorage.getItem(`${WALLET_UI_ENABLED_CHAINS_PREFIX}_${npub}`) ?? '')).toEqual({
      v: 2,
      chains: ['sepolia'],
    });
  });

  it('does not persist local when saving in a release build', () => {
    setLocalDevChainAvailableForTest(false);
    saveWalletEnabledChains(npub, ['sepolia', 'local']);
    expect(loadWalletEnabledChains(npub)).toEqual(['sepolia']);
  });

  it('falls back to defaults when empty array stored', () => {
    localStorage.setItem(
      `${WALLET_UI_ENABLED_CHAINS_PREFIX}_${npub}`,
      JSON.stringify({ v: 1, chains: [] })
    );
    expect(loadWalletEnabledChains(npub)).toEqual(defaultWalletEnabledChains());
  });
});
