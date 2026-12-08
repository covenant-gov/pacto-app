<script lang="ts">
  import { t } from 'svelte-i18n';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
</script>

<div class="wallet-balance-skeleton" role="status" aria-label={$t('wallet.loadingBalances')}>
  <Skeleton class="wallet-balance-skeleton-total" />
  {#each [0, 1, 2] as row (row)}
    <div class="wallet-balance-skeleton-row">
      <Skeleton class="wallet-balance-skeleton-symbol" />
      <div class="wallet-balance-skeleton-amounts">
        <Skeleton class="wallet-balance-skeleton-token" />
        <Skeleton class="wallet-balance-skeleton-fiat" />
      </div>
    </div>
  {/each}
</div>

<style>
  .wallet-balance-skeleton {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 12px;
  }

  .wallet-balance-skeleton :global(.wallet-balance-skeleton-total) {
    height: 1.25rem;
    width: 7.5rem;
  }

  .wallet-balance-skeleton-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
    padding: 8px 0;
    border-bottom: 1px solid var(--border-subtle);
  }

  .wallet-balance-skeleton :global(.wallet-balance-skeleton-symbol) {
    height: 0.875rem;
    width: 3.25rem;
    margin-top: 2px;
  }

  .wallet-balance-skeleton-amounts {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 4px;
  }

  .wallet-balance-skeleton :global(.wallet-balance-skeleton-token) {
    height: 0.875rem;
    width: 5.5rem;
  }

  .wallet-balance-skeleton :global(.wallet-balance-skeleton-fiat) {
    height: 0.75rem;
    width: 4.25rem;
  }
</style>
