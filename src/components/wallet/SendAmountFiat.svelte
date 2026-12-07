<script lang="ts">
  import { t, locale } from 'svelte-i18n';
  import { formatApproxFiatUsd } from '../../lib/wallet/pricing';
  import type { AmountFiatLine } from '../../lib/wallet/fiat-display';

  let { line }: { line: AmountFiatLine } = $props();
</script>

<p class="send-amount-fiat" role="status">
  {#if line.kind === 'testnet'}
    {$t('wallet.fiatTestnetNoValue')}
  {:else if line.kind === 'loading'}
    {$t('wallet.loadingUsdRates')}
  {:else if line.kind === 'empty'}
    {$t('wallet.enterAmountForUsd')}
  {:else if line.kind === 'unpriced'}
    {$t('wallet.usdUnavailable')}
  {:else if line.kind === 'unavailable'}
    {line.message || $t('wallet.usdUnavailable')}
  {:else}
    {formatApproxFiatUsd(line.usd, $locale)}
  {/if}
</p>

<style>
  .send-amount-fiat {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;
    margin: 0;
    font-size: 0.8125rem;
    color: var(--text-secondary);
  }
</style>
