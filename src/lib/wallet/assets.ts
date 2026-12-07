/**
 * Canonical token table for DM WalletBar transfers.
 * Source of truth: `wallet-assets.json`. The Tauri backend embeds the same file at compile time
 * (`src-tauri/src/wallet_chain_config.rs`); edit addresses/decimals/explorer paths here only.
 */

import type { Address } from 'viem';
import { get } from 'svelte/store';
import { t } from 'svelte-i18n';
import type { SupportedChainId } from './chains';
import { productWalletChainIds } from './local-chain';

import walletAssetsJson from './wallet-assets.json';

export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000' as const;
export type WalletStablecoin = 'USDC' | 'USDT';

export type WalletAssetCode = 'ETH' | string;

export interface WalletNativeConfig {
  symbol: 'ETH';
  decimals: number;
}

export interface WalletErc20Config {
  address: Address;
  decimals: number;
  note?: string;
}

export interface WalletNetworkAssets {
  viemChainKey: string;
  displayName: string;
  explorerTxPath: string;
  native: WalletNativeConfig;
  tokens: Record<string, WalletErc20Config>;
}

export interface WalletAssetsFile {
  version: number;
  networks: Record<SupportedChainId, WalletNetworkAssets>;
}

export const WALLET_ASSETS = walletAssetsJson as WalletAssetsFile;

const CHAIN_KEYS = [
  'mainnet',
  'arbitrum',
  'sepolia',
  'local',
] as const satisfies readonly SupportedChainId[];

/** Chains that have a row in wallet-assets.json (must match SupportedChainId). */
export const WALLET_ASSETS_CHAIN_IDS: readonly SupportedChainId[] = CHAIN_KEYS;

export type WalletChainGroupId = 'l1' | 'l2' | 'testnet' | 'local';

export type WalletChainGroup = {
  id: WalletChainGroupId;
  label: string;
  chains: readonly SupportedChainId[];
};

/** Enabled-chains UI grouping (L1 / L2 / testnet / local). */
export const WALLET_CHAIN_GROUPS: ReadonlyArray<WalletChainGroup> = [
  { id: 'l1', label: 'lib.chainGroup.l1', chains: ['mainnet'] },
  { id: 'l2', label: 'lib.chainGroup.l2', chains: ['arbitrum'] },
  { id: 'testnet', label: 'lib.chainGroup.testnet', chains: ['sepolia'] },
  { id: 'local', label: 'lib.chainGroup.local', chains: ['local'] },
];

/** Catalog keys visible in pickers and Settings. Drops `local` in release. */
export function walletProductChainIds(): SupportedChainId[] {
  return productWalletChainIds(WALLET_ASSETS_CHAIN_IDS);
}

/** Enabled-chains groups with hidden chains (and empty groups) removed. */
export function walletProductChainGroups(): WalletChainGroup[] {
  const allowed = new Set(walletProductChainIds());
  return WALLET_CHAIN_GROUPS.filter((g) => g.chains.some((id) => allowed.has(id))).map((g) => ({
    id: g.id,
    label: g.label,
    chains: g.chains.filter((id) => allowed.has(id)),
  }));
}

export function getWalletAssetsForChain(chainId: SupportedChainId): WalletNetworkAssets | undefined {
  return WALLET_ASSETS.networks[chainId];
}

/** Human-readable network label for announcements / UI. */
export function getWalletNetworkDisplayName(chainId: SupportedChainId): string {
  return WALLET_ASSETS.networks[chainId]?.displayName ?? chainId;
}

const TX_HASH = /^0x[a-fA-F0-9]{64}$/;

/** `0x` + 64 hex, or null. */
export function normalizeTxHash(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withPrefix = `0x${trimmed.replace(/^0x/i, '')}`;
  return TX_HASH.test(withPrefix) ? withPrefix : null;
}

export function getExplorerTxUrl(chainId: SupportedChainId, txHash: string): string | null {
  const base = WALLET_ASSETS.networks[chainId]?.explorerTxPath;
  if (!base) return null;
  const h = normalizeTxHash(txHash);
  if (!h) return null;
  return `${base}${h}`;
}

function explorerHostFromChain(chainId: SupportedChainId): string | null {
  const path = WALLET_ASSETS.networks[chainId]?.explorerTxPath;
  if (!path) return null;
  try {
    return new URL(path).hostname.replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

/** User-facing explorer link label derived from configured `explorerTxPath` hostname (e.g. sepolia.etherscan.io). */
export function explorerTxLinkLabel(chainId: SupportedChainId): string {
  const host = explorerHostFromChain(chainId);
  if (!host) return get(t)('lib.explorer.viewOnBlockExplorer');
  return get(t)('lib.explorer.viewOn', { values: { host } });
}

/** Verify-action label from `explorerTxPath` hostname (e.g. Verify on sepolia.etherscan.io). */
export function explorerTxVerifyLabel(chainId: SupportedChainId): string {
  const host = explorerHostFromChain(chainId);
  if (!host) return get(t)('lib.explorer.verifyOnBlockExplorer');
  return get(t)('lib.explorer.verifyOn', { values: { host } });
}

export function listWalletAssetOptionsForChain(chainId: SupportedChainId): {
  code: WalletAssetCode;
  kind: 'native' | 'erc20';
  address?: Address;
  decimals: number;
}[] {
  const net = WALLET_ASSETS.networks[chainId];
  if (!net) return [];
  const out: {
    code: WalletAssetCode;
    kind: 'native' | 'erc20';
    address?: Address;
    decimals: number;
  }[] = [
    {
      code: 'ETH',
      kind: 'native',
      decimals: net.native.decimals,
    },
  ];
  for (const [sym, token] of Object.entries(net.tokens)) {
    if (token.address.toLowerCase() === ZERO_ADDRESS) continue;
    out.push({
      code: sym,
      kind: 'erc20',
      address: token.address,
      decimals: token.decimals,
    });
  }
  return out;
}
