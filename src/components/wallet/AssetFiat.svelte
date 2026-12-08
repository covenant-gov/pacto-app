<script lang="ts">
  import { t, locale } from 'svelte-i18n';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import InfoTip from '../ui/InfoTip.svelte';
  import { formatApproxFiatUsd } from '../../lib/wallet/pricing';
  import type { FiatKind } from '../../lib/wallet/fiat-display';

  let {
    kind,
    usdValue = null,
    asOfMs = null,
  }: {
    kind: FiatKind;
    usdValue?: number | null;
    asOfMs?: number | null;
  } = $props();

  const asOfLabel = $derived.by(() => {
    if (kind !== 'stale' || asOfMs == null) return '';
    const time = new Intl.DateTimeFormat($locale ?? 'en', {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(asOfMs));
    return $t('wallet.fiatAsOf', { values: { time } });
  });
</script>

<span class="asset-fiat">
  {#if kind === 'loading'}
    <Skeleton class="asset-fiat-skeleton" />
  {:else if kind === 'testnet'}
    <span class="asset-fiat-muted">{$t('wallet.fiatTestnetNoValue')}</span>
  {:else if kind === 'value' || kind === 'zero'}
    <span class="asset-fiat-value">{formatApproxFiatUsd(usdValue ?? 0, $locale)}</span>
  {:else if kind === 'stale'}
    <span class="asset-fiat-value">{formatApproxFiatUsd(usdValue ?? 0, $locale)}</span>
    {#if asOfLabel}
      <span class="asset-fiat-muted">{asOfLabel}</span>
    {/if}
  {:else if kind === 'unpriced'}
    <span class="asset-fiat-muted">—</span>
    <InfoTip text={$t('wallet.fiatUnpriced')} ariaLabel={$t('wallet.fiatUnpriced')} />
  {:else}
    <span class="asset-fiat-muted">—</span>
    <InfoTip text={$t('wallet.fiatUnavailable')} ariaLabel={$t('wallet.fiatUnavailable')} />
  {/if}
</span>

<style>
  .asset-fiat {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 4px 8px;
    font-size: 0.75rem;
    line-height: 1.3;
    color: var(--text-muted);
  }

  .asset-fiat-value {
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }

  .asset-fiat-muted {
    color: var(--text-muted);
  }

  :global(.asset-fiat-skeleton) {
    width: 4.5rem;
    height: 0.75rem;
  }
</style>
