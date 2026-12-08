<script lang="ts">
  import { t, locale } from 'svelte-i18n';
  import type { WalletSummaryNetwork, WalletUsdPricingStatus } from '../../lib/wallet/backend-wallet';
  import { listedNetworksAreFiatTestnet } from '../../lib/wallet/fiat-display';
  import { formatApproxFiatUsd } from '../../lib/wallet/pricing';

  let {
    status,
    total,
    networks,
    compact = false,
  }: {
    status: WalletUsdPricingStatus;
    total: number | null;
    networks: WalletSummaryNetwork[];
    compact?: boolean;
  } = $props();

  const testnetOnly = $derived(listedNetworksAreFiatTestnet(networks));
</script>

<p class="wallet-fiat-total" class:compact>
  {#if testnetOnly}
    {$t('wallet.fiatTestnetNoValue')}
  {:else if status === 'unavailable' || total == null}
    {$t('wallet.totalUsdUnavailable')}
  {:else}
    {#if status === 'partial'}
      {$t('wallet.totalUsdPartial')}
    {:else}
      {$t('wallet.totalApprox')}
    {/if}
    <strong>{formatApproxFiatUsd(total, $locale)}</strong>
  {/if}
</p>

<style>
  .wallet-fiat-total {
    margin: 14px 0 0;
    font-size: 0.9375rem;
    color: var(--text-secondary);
  }

  .wallet-fiat-total strong {
    font-variant-numeric: tabular-nums;
    color: var(--text-primary);
  }

  .compact {
    margin: 0 0 12px;
    font-size: 0.8125rem;
    line-height: 1.4;
  }
</style>
