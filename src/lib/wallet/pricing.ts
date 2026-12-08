/**
 * USD display prices from Chainlink Data Feeds (via Tauri `wallet_get_usd_spot_prices`).
 * Display uses mainnet / arbitrum only; sepolia and local never show `$`.
 * There are no static price fallbacks: if the oracle/RPC path fails, callers get an error result.
 */

import { invoke } from '@tauri-apps/api/core';
import { get } from 'svelte/store';
import { locale, t } from 'svelte-i18n';

/** Matches Rust `CACHE_TTL` in `wallet_prices.rs`. Document both; do not copy the seconds into Rust. */
export const WALLET_USD_PRICE_TTL_MS = 90_000;

function isKnownUsdAsset(code: string): boolean {
  const c = code.toUpperCase();
  return c === 'ETH' || c === 'WETH' || c === 'USDC' || c === 'USDT';
}

export interface WalletUsdSpotPrices {
  ethUsd: number;
  usdcUsd: number;
  usdtUsd: number;
  /** On success, `chainlink`. */
  source: string;
  /** Resolved feed network: `ethereum-mainnet` | `arbitrum` | `sepolia`. */
  feedNetwork: string;
  fetchedAtMsEpoch: number;
}

export type WalletUsdSpotPricesResult =
  | { ok: true; prices: WalletUsdSpotPrices }
  | { ok: false; message: string };

function isTauri(): boolean {
  return typeof window !== 'undefined' && !!(window as { __TAURI__?: unknown }).__TAURI__;
}

const userFacingOracleFailure = (): string => get(t)('wallet.errors.usdPricesUnavailable');

/**
 * Fetches Chainlink-backed USD spot prices for `networkKey` (90s server-side cache per feed network).
 * Returns `ok: false` when not in Tauri or when the oracle/RPC call fails — never fabricates rates.
 */
export async function getWalletUsdSpotPrices(
  networkKey: string
): Promise<WalletUsdSpotPricesResult> {
  if (!isTauri()) {
    return {
      ok: false,
      message:
        'USD prices from Chainlink are only available in the Pacto desktop app (Tauri), not in a plain browser preview.',
    };
  }
  try {
    const prices = await invoke<WalletUsdSpotPrices>('wallet_get_usd_spot_prices', {
      networkKey,
    });
    return { ok: true, prices };
  } catch {
    return { ok: false, message: userFacingOracleFailure() };
  }
}

function usdPerUnit(prices: WalletUsdSpotPrices, code: string): number {
  switch (code.toUpperCase()) {
    case 'ETH':
    case 'WETH':
      return prices.ethUsd;
    case 'USDC':
      return prices.usdcUsd;
    case 'USDT':
      return prices.usdtUsd;
    default:
      return 0;
  }
}

function fiatLocale(localeTag?: string | null): string {
  const tag = localeTag?.trim();
  return tag || 'en';
}

/**
 * Converts a human decimal amount string to a USD estimate using live oracle prices.
 * Returns `null` if the amount is invalid or the rate is non-finite.
 */
export function amountToApproxUsd(
  amountDecimal: string,
  assetCode: string,
  prices: WalletUsdSpotPrices
): number | null {
  const n = Number.parseFloat(amountDecimal.trim());
  if (!Number.isFinite(n) || n < 0) return null;
  if (!isKnownUsdAsset(assetCode)) return null;
  const rate = usdPerUnit(prices, assetCode);
  if (!Number.isFinite(rate) || rate <= 0) return null;
  return n * rate;
}

/**
 * Formats a USD number for display. Always two cents. Locale from svelte-i18n unless passed.
 */
export function formatApproxUsd(usd: number, localeTag?: string | null): string {
  if (!Number.isFinite(usd)) return '—';
  const tag = fiatLocale(localeTag ?? get(locale));
  return new Intl.NumberFormat(tag, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(usd);
}

/** Display estimate with a leading ≈. Non-finite values stay an em dash. */
export function formatApproxFiatUsd(usd: number, localeTag?: string | null): string {
  const formatted = formatApproxUsd(usd, localeTag);
  if (formatted === '—') return formatted;
  return `≈ ${formatted}`;
}
