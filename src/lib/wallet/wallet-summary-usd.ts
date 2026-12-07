/**
 * Filter-scoped USD totals for wallet summary rows (null oracle lines are never zeroed).
 * Sepolia and local never enter the sum.
 */

import type { WalletSummaryNetwork, WalletUsdPricingStatus } from './backend-wallet';
import { isFiatSettlementNetwork, isPricedFiatSymbol } from './fiat-display';

/** Sum of non-null `usdValue` lines on settlement networks; `null` when none are priced. */
export function sumPricedUsd(networks: WalletSummaryNetwork[]): number | null {
  let sum = 0;
  let any = false;
  for (const net of networks) {
    if (net.error) continue;
    if (!isFiatSettlementNetwork(net.network)) continue;
    for (const a of net.assets) {
      if (a.usdValue == null) continue;
      sum += a.usdValue;
      any = true;
    }
  }
  return any ? sum : null;
}

/**
 * Completeness for a filtered network list: only settlement-network assets that
 * normally carry oracle USD count. Networks with RPC errors are ignored.
 */
export function pricingStatusForNetworks(networks: WalletSummaryNetwork[]): WalletUsdPricingStatus {
  let expected = 0;
  let priced = 0;
  for (const net of networks) {
    if (net.error) continue;
    if (!isFiatSettlementNetwork(net.network)) continue;
    for (const a of net.assets) {
      if (!isPricedFiatSymbol(a.symbol)) continue;
      expected += 1;
      if (a.usdValue != null) priced += 1;
    }
  }
  if (expected === 0 || priced === 0) return 'unavailable';
  if (priced === expected) return 'complete';
  return 'partial';
}
