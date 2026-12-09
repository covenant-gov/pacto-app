/**
 * USD display for DM send, request, the home balance line, and thread cards.
 * Sepolia uses the mainnet Chainlink book. Local stays unpriced.
 * Profile totals and settlement networks are unchanged.
 */

import { isPricedFiatSymbol } from './fiat-display';
import { amountToApproxUsd, type WalletUsdSpotPrices } from './pricing';

export type DmAmountPriceFeed = 'mainnet' | 'arbitrum';

export type DmHeadlineAsset = {
  network: string;
  symbol: string;
  balanceRaw: string;
  decimals: number;
  balanceDecimal: string;
};

/** Feed key for a DM amount. `null` means show no dollar (local / unknown). */
export function dmAmountPriceFeed(network: string): DmAmountPriceFeed | null {
  const key = network.trim().toLowerCase();
  if (key === 'arbitrum') return 'arbitrum';
  if (key === 'mainnet' || key === 'sepolia') return 'mainnet';
  return null;
}

/** True when the dollar figure is the mainnet book shown against Sepolia balances. */
export function dmAmountUsesMainnetSpot(network: string): boolean {
  return network.trim().toLowerCase() === 'sepolia';
}

/**
 * USD typed by the user → token amount string that can be signed.
 * Returns null when the asset is unpriced or the USD text is not a finite amount.
 */
export function approxUsdToTokenAmount(
  usdDecimal: string,
  assetCode: string,
  prices: WalletUsdSpotPrices,
): string | null {
  if (!isPricedFiatSymbol(assetCode)) return null;
  const cleaned = usdDecimal.trim().replace(/[$,\s]/g, '');
  if (!cleaned) return null;
  const usd = Number.parseFloat(cleaned);
  if (!Number.isFinite(usd) || usd < 0) return null;
  const perToken = amountToApproxUsd('1', assetCode, prices);
  if (perToken == null || perToken <= 0) return null;
  if (usd === 0) return '0';
  const token = usd / perToken;
  if (!Number.isFinite(token) || token < 0) return null;
  return formatPlainDecimal(token);
}

/** First ETH row in list order, otherwise the first asset. */
export function dmHeadlineAsset(
  networks: {
    network: string;
    assets: { symbol: string; balanceRaw: string; decimals: number; balanceDecimal: string }[];
  }[],
): DmHeadlineAsset | null {
  for (const net of networks) {
    const eth = net.assets.find((asset) => asset.symbol === 'ETH');
    if (eth) {
      return {
        network: net.network,
        symbol: eth.symbol,
        balanceRaw: eth.balanceRaw,
        decimals: eth.decimals,
        balanceDecimal: eth.balanceDecimal,
      };
    }
  }
  for (const net of networks) {
    const first = net.assets[0];
    if (!first) continue;
    return {
      network: net.network,
      symbol: first.symbol,
      balanceRaw: first.balanceRaw,
      decimals: first.decimals,
      balanceDecimal: first.balanceDecimal,
    };
  }
  return null;
}

/** Fixed decimal without scientific notation. Trailing zeros trimmed. */
function formatPlainDecimal(n: number): string {
  const abs = Math.abs(n);
  const digits = abs >= 0.000001 ? 8 : 12;
  const fixed = n.toFixed(digits);
  return fixed.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}
