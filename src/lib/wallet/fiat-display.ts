/**
 * Display-only USD estimates for wallet rows and send amounts.
 * Settlement networks: mainnet and arbitrum. Sepolia/local never show `$`.
 */

import type { WalletSummaryNetwork } from './backend-wallet';
import { WALLET_USD_PRICE_TTL_MS, amountToApproxUsd, type WalletUsdSpotPrices } from './pricing';

export const FIAT_SETTLEMENT_NETWORKS = new Set(['mainnet', 'arbitrum']);
export const PRICED_FIAT_SYMBOLS = new Set(['ETH', 'WETH', 'USDC', 'USDT']);

export function isFiatSettlementNetwork(network: string): boolean {
  return FIAT_SETTLEMENT_NETWORKS.has(network);
}

export function isPricedFiatSymbol(symbol: string): boolean {
  return PRICED_FIAT_SYMBOLS.has(symbol.toUpperCase());
}

export function settlementNetworks(networks: WalletSummaryNetwork[]): WalletSummaryNetwork[] {
  return networks.filter((n) => isFiatSettlementNetwork(n.network));
}

/** True when the list has rows and none of them are settlement networks. */
export function listedNetworksAreFiatTestnet(networks: WalletSummaryNetwork[]): boolean {
  return networks.length > 0 && settlementNetworks(networks).length === 0;
}

export type FiatKind =
  | 'loading'
  | 'value'
  | 'stale'
  | 'zero'
  | 'unavailable'
  | 'unpriced'
  | 'testnet';

export function fiatKindForAsset(opts: {
  network: string;
  symbol: string;
  usdValue: number | null;
  fetchedAtMs: number | null;
  nowMs: number;
  summaryLoading: boolean;
}): FiatKind {
  if (!isFiatSettlementNetwork(opts.network)) return 'testnet';
  if (!isPricedFiatSymbol(opts.symbol)) return 'unpriced';
  if (opts.usdValue == null) return opts.summaryLoading ? 'loading' : 'unavailable';
  if (!Number.isFinite(opts.usdValue)) return 'unavailable';
  if (opts.usdValue === 0) return 'zero';
  const fetchedAt = opts.fetchedAtMs;
  if (fetchedAt != null && opts.nowMs - fetchedAt > WALLET_USD_PRICE_TTL_MS) return 'stale';
  return 'value';
}

export type AmountFiatLine =
  | { kind: 'testnet' }
  | { kind: 'loading' }
  | { kind: 'empty' }
  | { kind: 'unpriced' }
  | { kind: 'unavailable'; message?: string }
  | { kind: 'value'; usd: number };

/** USD line for a typed send/request amount. */
export function amountFiatLine(opts: {
  network: string;
  assetCode: string;
  amountDecimal: string;
  amountValid: boolean;
  pricesResult: { ok: true; prices: WalletUsdSpotPrices } | { ok: false; message: string } | null;
}): AmountFiatLine {
  if (!isFiatSettlementNetwork(opts.network)) return { kind: 'testnet' };
  if (!isPricedFiatSymbol(opts.assetCode)) {
    return opts.amountValid ? { kind: 'unpriced' } : { kind: 'empty' };
  }
  if (opts.pricesResult === null) return { kind: 'loading' };
  if (!opts.pricesResult.ok) return { kind: 'unavailable', message: opts.pricesResult.message };
  if (!opts.amountValid) return { kind: 'empty' };
  const usd = amountToApproxUsd(opts.amountDecimal, opts.assetCode, opts.pricesResult.prices);
  if (usd == null) return { kind: 'unavailable' };
  return { kind: 'value', usd };
}
