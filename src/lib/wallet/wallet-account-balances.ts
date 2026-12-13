import type { WalletSummary, WalletSummaryNetwork, WalletUsdPricingStatus } from './backend-wallet';
import type { SupportedChainId } from './chains';
import { isFiatSettlementNetwork } from './fiat-display';
import { walletProductChainIds } from './assets';
import { pricingStatusForNetworks, sumPricedUsd } from './wallet-summary-usd';

export type SettlementHeadline = {
  status: WalletUsdPricingStatus;
  fiatTotal: number | null;
  ethRaw: string | null;
};

const RAW_UINT = /^\d+$/;

function ethWei(net: WalletSummaryNetwork): bigint | null {
  if (net.error) return null;
  const eth = net.assets.find((asset) => asset.symbol === 'ETH');
  const raw = eth?.balanceRaw.trim() ?? '';
  if (!RAW_UINT.test(raw)) return null;
  return BigInt(raw);
}

/** Enabled chains the product actually lists. Drops Anvil when the dev chain is hidden. */
export function enabledProductChains(enabled: ReadonlySet<string>): SupportedChainId[] {
  return walletProductChainIds().filter((id) => enabled.has(id));
}

/** Settlement chains first, then test networks, in product order. */
export function partitionWalletChains(chainIds: readonly SupportedChainId[]): {
  live: SupportedChainId[];
  test: SupportedChainId[];
} {
  const live: SupportedChainId[] = [];
  const test: SupportedChainId[] = [];
  for (const id of chainIds) {
    if (isFiatSettlementNetwork(id)) live.push(id);
    else test.push(id);
  }
  return { live, test };
}

/** Sum of native ETH on settlement networks. Test networks never contribute. */
export function settlementEthRaw(networks: readonly WalletSummaryNetwork[]): string | null {
  let sum = 0n;
  let any = false;
  for (const net of networks) {
    if (!isFiatSettlementNetwork(net.network)) continue;
    const wei = ethWei(net);
    if (wei == null) continue;
    sum += wei;
    any = true;
  }
  return any ? sum.toString() : null;
}

export function accountSettlementHeadline(summary: WalletSummary | null): SettlementHeadline {
  if (!summary) return { status: 'unavailable', fiatTotal: null, ethRaw: null };
  const settlement = summary.networks.filter((net) => isFiatSettlementNetwork(net.network));
  const status = pricingStatusForNetworks(settlement);
  return {
    status,
    fiatTotal: status === 'unavailable' ? null : sumPricedUsd(settlement),
    ethRaw: settlementEthRaw(summary.networks),
  };
}

/** Native ETH on one test chain, or null when that chain has no readable ETH row. */
export function testChainEthRaw(summary: WalletSummary | null, chainId: SupportedChainId): string | null {
  const net = summary?.networks.find((row) => row.network === chainId);
  if (!net || isFiatSettlementNetwork(chainId)) return null;
  const wei = ethWei(net);
  return wei == null ? null : wei.toString();
}

export function combineSettlementHeadlines(rows: readonly SettlementHeadline[]): SettlementHeadline {
  let fiat = 0;
  let anyFiat = false;
  let eth = 0n;
  let anyEth = false;
  let sawComplete = false;
  let sawPartial = false;
  let sawUnavailable = false;
  for (const row of rows) {
    if (row.status === 'partial') sawPartial = true;
    else if (row.status === 'complete') sawComplete = true;
    else sawUnavailable = true;
    if (row.fiatTotal != null && Number.isFinite(row.fiatTotal)) {
      fiat += row.fiatTotal;
      anyFiat = true;
    }
    if (row.ethRaw != null && RAW_UINT.test(row.ethRaw)) {
      eth += BigInt(row.ethRaw);
      anyEth = true;
    }
  }
  let status: WalletUsdPricingStatus = 'unavailable';
  if (anyFiat && sawPartial) status = 'partial';
  else if (anyFiat && sawComplete && sawUnavailable) status = 'partial';
  else if (anyFiat && sawComplete) status = 'complete';
  return {
    status,
    fiatTotal: status === 'unavailable' ? null : fiat,
    ethRaw: anyEth ? eth.toString() : null,
  };
}
