<script lang="ts">
  import { t, locale } from 'svelte-i18n';
  import { parseUnits } from 'viem';
  import { formatAssetAmount } from '../../lib/evm/format-token-amount';
  import { listWalletAssetOptionsForChain } from '../../lib/wallet/assets';
  import { tryParseSupportedChainId } from '../../lib/wallet/chains';
  import { dmAmountPriceFeed, dmAmountUsesMainnetSpot } from '../../lib/wallet/dm-amount-price';
  import { isPricedFiatSymbol } from '../../lib/wallet/fiat-display';
  import {
    amountToApproxUsd,
    formatApproxFiatUsd,
    getWalletUsdSpotPrices,
    type WalletUsdSpotPricesResult,
  } from '../../lib/wallet/pricing';
  import InfoTip from '../ui/InfoTip.svelte';

  let {
    network,
    asset,
    amountHuman,
    decimals = undefined,
    layout = 'token',
  }: {
    network: string;
    asset: string;
    /** Human decimal (balance or signed amount), not a raw integer. */
    amountHuman: string;
    decimals?: number;
    /** Home headline leads with fiat. Cards stay token-first. */
    layout?: 'token' | 'fiat';
  } = $props();

  const feed = $derived(dmAmountPriceFeed(network));
  const mainnetSpot = $derived(dmAmountUsesMainnetSpot(network));
  const priced = $derived(isPricedFiatSymbol(asset));

  const tokenDecimals = $derived.by(() => {
    if (decimals != null) return decimals;
    const chain = tryParseSupportedChainId(network);
    if (chain) {
      const row = listWalletAssetOptionsForChain(chain).find((option) => option.code === asset);
      if (row) return row.decimals;
    }
    const symbol = asset.toUpperCase();
    if (symbol === 'ETH' || symbol === 'WETH') return 18;
    return undefined;
  });

  const tokenLabel = $derived.by(() => {
    const dec = tokenDecimals;
    const rawText = amountHuman.trim();
    if (dec == null || !rawText) return rawText || '—';
    try {
      const raw = parseUnits(rawText.replace(/,/g, ''), dec);
      return formatAssetAmount(raw, { symbol: asset, decimals: dec }) ?? rawText;
    } catch {
      return rawText;
    }
  });

  let pricesResult = $state<WalletUsdSpotPricesResult | null>(null);
  let fetchKey = $state('');
  let fetchGen = 0;

  $effect(() => {
    const key = feed;
    if (!key || !priced) {
      fetchKey = '';
      pricesResult = null;
      return;
    }
    if (key === fetchKey) return;
    fetchKey = key;
    fetchGen += 1;
    const gen = fetchGen;
    pricesResult = null;
    void getWalletUsdSpotPrices(key).then((result) => {
      if (gen !== fetchGen) return;
      pricesResult = result;
    });
  });

  const usd = $derived.by(() => {
    if (!feed || !priced || !pricesResult?.ok) return null;
    return amountToApproxUsd(amountHuman, asset, pricesResult.prices);
  });
</script>

<span class="dm-amount-pair" class:dm-amount-pair--fiat={layout === 'fiat'}>
  {#if layout === 'fiat'}
    {@render fiat()}
    <span class="dm-amount-token">{tokenLabel} {asset}</span>
  {:else}
    <span class="dm-amount-token">{tokenLabel} {asset}</span>
    {@render fiat()}
  {/if}
</span>

{#snippet fiat()}
  {#if feed && priced}
    {#if pricesResult == null}
      <span class="dm-amount-usd">{$t('wallet.loadingUsdRates')}</span>
    {:else if pricesResult.ok && usd != null}
      <span class="dm-amount-usd">{formatApproxFiatUsd(usd, $locale)}</span>
      {#if mainnetSpot}
        <InfoTip text={$t('wallet.sepoliaMainnetSpot')} ariaLabel={$t('wallet.sepoliaMainnetSpot')} />
      {/if}
    {:else if pricesResult.ok}
      <InfoTip text={$t('wallet.fiatUnpriced')} ariaLabel={$t('wallet.fiatUnpriced')} />
    {:else}
      <InfoTip
        text={pricesResult.message || $t('wallet.fiatUnavailable')}
        ariaLabel={$t('wallet.fiatUnavailable')}
      />
    {/if}
  {:else if feed}
    <InfoTip text={$t('wallet.fiatUnpriced')} ariaLabel={$t('wallet.fiatUnpriced')} />
  {/if}
{/snippet}

<style>
  .dm-amount-pair {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 8px;
    min-width: 0;
    font-variant-numeric: tabular-nums;
  }

  .dm-amount-pair--fiat {
    align-items: baseline;
  }

  .dm-amount-pair--fiat .dm-amount-usd {
    font-size: 1.25rem;
    font-weight: 700;
    color: var(--text-primary);
  }

  .dm-amount-pair--fiat .dm-amount-token {
    font-weight: 500;
    color: var(--text-secondary);
  }

  .dm-amount-token {
    font-weight: 600;
    color: var(--text-primary);
  }

  .dm-amount-usd {
    color: var(--text-secondary);
    font-weight: 500;
  }
</style>
