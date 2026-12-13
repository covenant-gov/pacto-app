<script lang="ts">
  import { untrack } from 'svelte';
  import { t } from 'svelte-i18n';
  import {
    evmAccountDisplayName,
    listEvmAccounts,
    primaryEvmAccountTick,
    squadEvmAccounts,
    type EvmAccountRow,
  } from '../../lib/wallet/evm-accounts';
  import {
    getWalletSummary,
    walletProductChainIds,
    watchedRowsToWire,
    type WalletSummary,
  } from '../../lib/wallet';
  import { loadNetworkFilter, PROFILE_NETWORK_FILTER_PREFIX } from '../../lib/wallet/network-filter';
  import { walletUiEnabledChainsTick } from '../../lib/wallet/wallet-ui-prefs';
  import { loadWalletViewPrefs } from '../../lib/wallet/wallet-view-prefs';
  import { walletWatchedTokensTick } from '../../lib/wallet/watched-tokens';
  import {
    networksForBalanceList,
    summaryPricing,
    walletSummaryFetchKey,
  } from '../../lib/wallet/wallet-summary-view';
  import { openAccountWallet } from '../../stores/navigation';
  import CopyableKeyPill from '../ui/CopyableKeyPill.svelte';
  import WalletFiatTotal from '../wallet/WalletFiatTotal.svelte';

  let { accountNpub }: { accountNpub: string } = $props();

  let evmAccountList = $state<EvmAccountRow[]>([]);
  let summary = $state<WalletSummary | null>(null);
  let summaryAddress = $state<string | null>(null);
  let summaryLoading = $state(false);
  let loadSeq = 0;

  const squadAccounts = $derived(squadEvmAccounts(evmAccountList));
  const primary = $derived(squadAccounts.find((a) => a.isActive) ?? squadAccounts[0] ?? null);
  const address = $derived(primary?.address?.trim() || null);

  const prefs = $derived.by(() => {
    void $walletUiEnabledChainsTick;
    void $walletWatchedTokensTick;
    return loadWalletViewPrefs(accountNpub);
  });
  const enabledSet = $derived(prefs.enabledSet);
  const watchedRows = $derived(prefs.watchedRows);
  const enabledChainsOrdered = $derived(walletProductChainIds().filter((id) => enabledSet.has(id)));
  const networkFilter = $derived(loadNetworkFilter(PROFILE_NETWORK_FILTER_PREFIX));

  $effect(() => {
    void accountNpub;
    void $primaryEvmAccountTick;
    void listEvmAccounts()
      .then((rows) => {
        evmAccountList = rows ?? [];
      })
      .catch(() => {
        evmAccountList = [];
      });
  });

  async function refreshSummary() {
    const seq = ++loadSeq;
    const nextAddress = address;
    if (!nextAddress) {
      summary = null;
      summaryAddress = null;
      summaryLoading = false;
      return;
    }
    if (summaryAddress !== nextAddress) {
      summary = null;
    }
    summaryLoading = true;
    const result = await getWalletSummary(
      watchedRowsToWire(watchedRows),
      enabledChainsOrdered,
      nextAddress,
    );
    if (seq !== loadSeq) return;
    if (result.ok) {
      summary = result.summary;
      summaryAddress = nextAddress;
    } else if (summaryAddress !== nextAddress) {
      summary = null;
      summaryAddress = null;
    }
    summaryLoading = false;
  }

  const summaryKey = $derived(
    walletSummaryFetchKey(address, enabledChainsOrdered, watchedRowsToWire(watchedRows)),
  );

  $effect(() => {
    void summaryKey;
    untrack(() => void refreshSummary());
  });

  const networksForBalance = $derived(networksForBalanceList(summary, networkFilter, enabledSet));
  const pricing = $derived(summaryPricing(summary, networkFilter, networksForBalance));
</script>

<section class="wallet-card" aria-labelledby="profile-wallet-card-title">
  <div class="wallet-card-head">
    <h2 id="profile-wallet-card-title">{$t('wallet.walletTitle')}</h2>
    <button type="button" class="wallet-card-manage" onclick={() => openAccountWallet()}>
      {$t('profile.walletManage')}
    </button>
  </div>
  {#if primary && address}
    <p class="wallet-card-name">{evmAccountDisplayName(primary)}</p>
    <CopyableKeyPill value={address} ariaLabel={$t('wallet.copyAddressToClipboard')} />
  {/if}
  {#if address}
    {#if summaryLoading && !summary}
      <p class="wallet-card-status" role="status">{$t('wallet.loadingBalances')}</p>
    {:else if summary && summaryAddress === address}
      <WalletFiatTotal
        status={pricing.status}
        total={pricing.total}
        networks={networksForBalance}
        compact
      />
    {:else if !summaryLoading}
      <WalletFiatTotal status="unavailable" total={null} networks={[]} compact />
    {/if}
  {/if}
</section>

<style>
  .wallet-card {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    min-width: 0;
    padding: 16px;
    border: 1px solid var(--border-subtle);
    border-radius: 12px;
    background: var(--bg-elevated);
  }

  .wallet-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
  }

  .wallet-card-head h2 {
    margin: 0;
    font-size: 1.125rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .wallet-card-manage {
    min-height: 40px;
    padding: 0 12px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--brand);
    font: inherit;
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
  }

  .wallet-card-manage:hover {
    background: var(--bg-hover);
  }

  .wallet-card-manage:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .wallet-card-name {
    margin: 0;
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .wallet-card-status {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--text-muted);
  }
</style>
