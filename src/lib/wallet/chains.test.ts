import { describe, expect, it } from 'vitest';
import {
  SUPPORTED_CHAINS,
  createWalletPublicClient,
  explorerAddressUrl,
  explorerNftContractUrl,
  explorerNftItemUrl,
  getChainConfig,
  parseSupportedChainId,
  safeAppHomeUrl,
  tryParseSupportedChainId,
} from './chains';

describe('SUPPORTED_CHAINS.local', () => {
  it('is Anvil with chain id 31337', () => {
    expect(SUPPORTED_CHAINS.local.id).toBe(31_337);
    expect(SUPPORTED_CHAINS.local.name).toBe('Anvil');
    expect(SUPPORTED_CHAINS.local.nativeCurrency).toEqual({
      decimals: 18,
      name: 'Ether',
      symbol: 'ETH',
    });
    expect(SUPPORTED_CHAINS.local.rpcUrls.default.http).toEqual(['http://127.0.0.1:8545']);
  });
});

describe('parseSupportedChainId', () => {
  it('recognizes the canonical local key (case-insensitive)', () => {
    expect(parseSupportedChainId('local')).toBe('local');
    expect(parseSupportedChainId('LOCAL')).toBe('local');
    expect(parseSupportedChainId('  local  ')).toBe('local');
  });

  it('falls back to sepolia for unknown values (including the retired anvil alias)', () => {
    expect(parseSupportedChainId('anvil')).toBe('sepolia');
    expect(parseSupportedChainId('hardhat')).toBe('sepolia');
    expect(parseSupportedChainId('')).toBe('sepolia');
    expect(parseSupportedChainId(undefined)).toBe('sepolia');
  });
});

describe('tryParseSupportedChainId', () => {
  it('returns null for empty or unknown chains', () => {
    expect(tryParseSupportedChainId('')).toBeNull();
    expect(tryParseSupportedChainId(undefined)).toBeNull();
    expect(tryParseSupportedChainId('anvil')).toBeNull();
  });

  it('recognizes aliases without defaulting', () => {
    expect(tryParseSupportedChainId('eth')).toBe('mainnet');
    expect(tryParseSupportedChainId('Sepolia')).toBe('sepolia');
  });
});

describe('getChainConfig', () => {
  it('returns Anvil chain and curated localhost RPC for local', () => {
    const { chain, rpcUrls } = getChainConfig('local');
    expect(chain.id).toBe(31_337);
    expect(rpcUrls).toContain('http://localhost:8545');
  });
});

describe('createWalletPublicClient', () => {
  it('creates a read client for local Anvil', () => {
    const client = createWalletPublicClient('local');
    expect(client.chain?.id).toBe(31_337);
  });
});

describe('explorerAddressUrl', () => {
  it('returns empty string for local (no explorer configured)', () => {
    expect(explorerAddressUrl('local', '0x1111111111111111111111111111111111111111')).toBe('');
  });
});

describe('explorerNftItemUrl', () => {
  const contract = '0x1111111111111111111111111111111111111111';

  it('builds the sepolia nft item path', () => {
    expect(explorerNftItemUrl('sepolia', contract, '7')).toBe(
      `https://sepolia.etherscan.io/nft/${contract}/7`,
    );
  });

  it('returns empty when the chain has no explorer', () => {
    expect(explorerNftItemUrl('local', contract, '7')).toBe('');
  });

  it('returns empty when contract or token id is blank', () => {
    expect(explorerNftItemUrl('sepolia', '  ', '7')).toBe('');
    expect(explorerNftItemUrl('sepolia', contract, '  ')).toBe('');
  });
});

describe('explorerNftContractUrl', () => {
  const contract = '0x1111111111111111111111111111111111111111';

  it('builds the sepolia token collection path', () => {
    expect(explorerNftContractUrl('sepolia', contract)).toBe(
      `https://sepolia.etherscan.io/token/${contract}`,
    );
  });

  it('returns empty when the chain has no explorer or the contract is blank', () => {
    expect(explorerNftContractUrl('local', contract)).toBe('');
    expect(explorerNftContractUrl('sepolia', '  ')).toBe('');
  });
});

describe('safeAppHomeUrl', () => {
  it('returns empty string for local (no Safe short name)', () => {
    expect(safeAppHomeUrl('local', '0x1111111111111111111111111111111111111111')).toBe('');
  });
});
