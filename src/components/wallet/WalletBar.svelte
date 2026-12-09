<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { get } from 'svelte/store';
  import { t } from 'svelte-i18n';
  import { getDmPeerEvmAddress } from '../../lib/api/wallet-peers';
  import { getEvmAddress } from '../../lib/api/auth';
  import {
    getActiveEvmSignerAddress,
    listEvmAccounts,
    primaryEvmAccountTick,
    setActiveEvmAccount,
    squadEvmAccounts,
    type EvmAccountRow,
  } from '../../lib/wallet/evm-accounts';
  import { getInvokeErrorMessage } from '../../lib/utils/tauri-errors';
  import AccountPicker from './AccountPicker.svelte';
  import CopyableKeyPill from '../ui/CopyableKeyPill.svelte';
  import {
    isWalletPeerInfoRequestInFlight,
    sendWalletPeerInfoRequest,
    walletPeerInfoRequestInFlightRevision,
  } from '../../lib/wallet/wallet-peer-exchange';
  import { profiles } from '../../stores/profiles';
  import { currentUser } from '../../stores/auth-session';
  import { resolveShownName } from '../../lib/username/shown-name';
  import { peerUsernameClaims, ensureShownName } from '../../stores/peer-username';
  import { usernameState } from '../../stores/username';
  import {
    getWalletSummary,
    walletProductChainIds,
    watchedRowsToWire,
    loadWatchedErc20Rows,
    type WalletSummary,
    type WatchedErc20Row,
    getMatchingCachedSummary,
    persistWalletSummaryCache,
    walletSummaryHydrated,
  } from '../../lib/wallet';
  import { loadWalletEnabledChains, walletUiEnabledChainsTick } from '../../lib/wallet/wallet-ui-prefs';
  import { walletWatchedTokensTick } from '../../lib/wallet/watched-tokens';
  import {
    WALLET_BAR_NETWORK_FILTER_PREFIX,
    coerceNetworkFilter,
    loadNetworkFilter,
    saveNetworkFilter,
    type NetworkFilter,
  } from '../../lib/wallet/network-filter';
  import { networksForBalanceList, walletSummaryFetchKey } from '../../lib/wallet/wallet-summary-view';
  import WalletBalanceList from './WalletBalanceList.svelte';
  import { showToast } from '../../stores/toast';
  import {
    walletSendPrefillFromRequest,
    dmWalletPeerExchangeTick,
    type WalletSendPrefillPayload,
  } from '../../stores/app';
  import WalletTransferStubModal from './WalletTransferStubModal.svelte';
  import WalletImportTokensModal from './WalletImportTokensModal.svelte';
  import DmAmountPair from './DmAmountPair.svelte';
  import InfoTip from '../ui/InfoTip.svelte';
  import { dmHeadlineAsset } from '../../lib/wallet/dm-amount-price';
  import RefreshIconButton from '../ui/RefreshIconButton.svelte';
  import WalletBalanceSkeleton from './WalletBalanceSkeleton.svelte';

  const tFn = get(t);

  interface Props {
    /** Active DM counterparty npub */
    npub: string;
    /** Send structured DM text to the active thread (same path as the composer). */
    postDmPlaintext?: ((content: string) => Promise<boolean>) | undefined;
  }

  let { npub, postDmPlaintext = undefined }: Props = $props();

  type MoneyMode = 'home' | 'send' | 'request' | 'share';

  let mode = $state<MoneyMode>('home');
  let importTokensModalOpen = $state(false);
  /** Form prefill when opening Send from Accept on a payment request card. */
  let sendModalPrefill: WalletSendPrefillPayload | null = $state(null);

  const contactProfile = $derived(npub ? $profiles[npub] : null);
  const contactDisplayName = $derived(
    npub
      ? resolveShownName({
          npub,
          profile: contactProfile,
          chain: {
            selfNpub: $currentUser?.npub,
            usernameState: $usernameState,
            peerClaims: $peerUsernameClaims,
          },
        }).name
      : tFn('wallet.anonymous'),
  );

  $effect(() => {
    if (npub) ensureShownName(npub);
  });

  let summaryLoading = $state(true);
  let summaryError: string | null = $state(null);
  let summary: WalletSummary | null = $state(null);
  let summaryFetchedAtMs = $state<number | null>(null);

  let networkFilter: NetworkFilter = $state('all');

  /** Logged-in account: watched ERC-20 list is keyed by this npub. */
  const accountNpub = $derived($currentUser?.npub ?? null);

  let watchedErc20Rows: WatchedErc20Row[] = $state([]);
  let evmAccountList = $state<EvmAccountRow[]>([]);
  let selectedAccountId = $state('');

  const squadAccounts = $derived(squadEvmAccounts(evmAccountList));
  const primaryAccount = $derived(squadAccounts.find((a) => a.isActive) ?? squadAccounts[0] ?? null);

  $effect(() => {
    const id = primaryAccount?.id ?? '';
    if (id) selectedAccountId = id;
  });

  const viewedAccount = $derived(squadAccounts.find((a) => a.id === selectedAccountId) ?? primaryAccount);
  const viewedAddress = $derived(viewedAccount?.address?.trim() || null);

  async function selectAccount(id: string) {
    if (!id || id === selectedAccountId) return;
    try {
      await setActiveEvmAccount(id);
      showToast(tFn('wallet.primaryAccountSaved'));
    } catch (e) {
      showToast(getInvokeErrorMessage(e, tFn('wallet.couldNotSetPrimaryAccount')));
    }
  }

  let peerWalletReady = $state(false);

  const peerInfoRequestInFlight = $derived.by(() => {
    void $walletPeerInfoRequestInFlightRevision;
    return npub ? isWalletPeerInfoRequestInFlight(npub) : false;
  });

  /** Unlock Send/Request only after pairwise `dm_peer_evm` exchange. */
  async function syncPeerWalletReady() {
    const peerNpub = npub;
    if (!peerNpub) {
      peerWalletReady = false;
      return;
    }
    try {
      const fromDm = await getDmPeerEvmAddress(peerNpub);
      if (npub !== peerNpub) return;
      peerWalletReady = Boolean(fromDm?.trim());
    } catch {
      if (npub !== peerNpub) return;
      peerWalletReady = false;
    }
  }

  $effect(() => {
    void npub;
    void $dmWalletPeerExchangeTick;
    void syncPeerWalletReady();
  });

  async function sendWalletInfoRequest() {
    const me = get(currentUser)?.npub;
    const peerNpub = npub;
    if (!me || !peerNpub || peerInfoRequestInFlight) return;
    if (peerWalletReady) {
      showToast(tFn('wallet.alreadyHavePayoutAddress'));
      return;
    }
    const post = postDmPlaintext;
    if (!post) {
      showToast(tFn('wallet.useDesktopAppForRequest'));
      return;
    }
    const result = await sendWalletPeerInfoRequest({
      peerNpub,
      requesterNpub: me,
      post,
      getMyEvmAddress: async () =>
        (await getActiveEvmSignerAddress())?.trim() || (await getEvmAddress())?.trim() || '',
    });
    if (npub !== peerNpub) return;
    if (result.ok) {
      showToast(tFn('wallet.requestSent'));
      return;
    }
    if (result.code === 'in_flight') return;
    if (result.code === 'no_address') {
      showToast(tFn('wallet.addOrSelectWallet'));
      return;
    }
    showToast(
      result.code === 'error'
        ? tFn('wallet.couldNotSendRequestShort')
        : tFn('wallet.couldNotSendRequest'),
    );
  }

  function reloadWatchedRows() {
    watchedErc20Rows = loadWatchedErc20Rows(accountNpub);
  }

  $effect(() => {
    void accountNpub;
    void $walletWatchedTokensTick;
    reloadWatchedRows();
  });

  $effect(() => {
    void accountNpub;
    void $primaryEvmAccountTick;
    void (async () => {
      const npubAtStart = accountNpub;
      if (!npubAtStart) {
        evmAccountList = [];
        return;
      }
      try {
        const rows = (await listEvmAccounts()) ?? [];
        if (accountNpub !== npubAtStart) return;
        evmAccountList = rows;
      } catch {
        if (accountNpub !== npubAtStart) return;
        evmAccountList = [];
      }
    })();
  });

  const enabledChainSet = $derived.by(() => {
    void $walletUiEnabledChainsTick;
    return new Set(loadWalletEnabledChains(accountNpub));
  });

  /** If the stored filter points at a chain the user disabled in Wallet view, fall back to "all". */
  $effect(() => {
    const next = coerceNetworkFilter(networkFilter, enabledChainSet);
    if (next === networkFilter) return;
    networkFilter = next;
    saveNetworkFilter(WALLET_BAR_NETWORK_FILTER_PREFIX, next);
  });

  const networksForBalance = $derived(networksForBalanceList(summary, networkFilter, enabledChainSet));


  /**
   * Network dropdown matches Wallet settings toggles (enabled chains), not only chains that appear
   * in the latest summary (zero-balance or missing RPC rows would otherwise disappear from the list).
   */
  const networkDropdownChainIds = $derived(
    walletProductChainIds().filter((id) => enabledChainSet.has(id))
  );

  let summaryAddress = $state<string | null>(null);
  let loadSeq = 0;

  async function refreshSummary() {
    const seq = ++loadSeq;
    const address = viewedAddress;
    const wire = watchedRowsToWire(watchedErc20Rows);
    const preCached = accountNpub && address ? getMatchingCachedSummary(accountNpub, wire, address) : null;

    if (!accountNpub || !address) {
      summary = null;
      summaryAddress = null;
      summaryError = null;
      summaryFetchedAtMs = null;
      summaryLoading = false;
      return;
    }

    const cachedAt = preCached ? (get(walletSummaryHydrated)?.fetchedAtMs ?? null) : null;
    if (summaryAddress !== address) {
      summary = preCached;
      summaryFetchedAtMs = cachedAt;
      summaryError = null;
    } else if (preCached) {
      summary = preCached;
      if (summaryFetchedAtMs == null) summaryFetchedAtMs = cachedAt;
      summaryError = null;
    } else {
      summaryError = null;
    }

    const hadDisplay = summary != null && summaryAddress === address;
    summaryLoading = true;

    const enabledChains = loadWalletEnabledChains(accountNpub);
    const r = await getWalletSummary(wire, enabledChains, address);
    if (seq !== loadSeq) return;
    if (r.ok) {
      summary = r.summary;
      summaryAddress = address;
      summaryError = null;
      summaryFetchedAtMs = Date.now();
      persistWalletSummaryCache(accountNpub, wire, r.summary, address);
    } else {
      summaryError = r.message;
      if (!hadDisplay && !preCached) {
        summary = null;
        summaryAddress = null;
        summaryFetchedAtMs = null;
      }
    }
    summaryLoading = false;
  }

  const summaryKey = $derived(
    walletSummaryFetchKey(viewedAddress, networkDropdownChainIds, watchedRowsToWire(watchedErc20Rows)),
  );

  $effect(() => {
    void summaryKey;
    untrack(() => void refreshSummary());
  });

  onMount(() => {
    networkFilter = loadNetworkFilter(WALLET_BAR_NETWORK_FILTER_PREFIX);
    const unsub = walletSendPrefillFromRequest.subscribe((v: WalletSendPrefillPayload | null) => {
      if (!v || v.targetNpub !== npub) return;
      walletSendPrefillFromRequest.set(null);
      sendModalPrefill = v;
      mode = 'send';
    });
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshSummary();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      unsub();
    };
  });

  function closeMoneyForm() {
    mode = 'home';
    sendModalPrefill = null;
  }

  async function shareAddress() {
    mode = 'share';
    if (!peerWalletReady) await sendWalletInfoRequest();
  }

  const headline = $derived(summary ? dmHeadlineAsset(networksForBalance) : null);
</script>

<aside id="wallet-bar" class="wallet-bar" aria-label={$t('wallet.walletTitle')}>
  <div class="wallet-bar-header">
    <p class="wallet-bar-eyebrow">{$t('wallet.moneyEyebrow')}</p>
    <h2 class="wallet-bar-title">{$t('wallet.withPeer', { values: { peerName: contactDisplayName } })}</h2>
  </div>

  {#if mode === 'send' || mode === 'request'}
    <div class="wallet-bar-section">
      <WalletTransferStubModal
        embedded
        mode={mode}
        {npub}
        peerDisplayName={contactDisplayName}
        watchedAssetRows={watchedErc20Rows}
        formPrefill={mode === 'send' ? sendModalPrefill : null}
        onClose={closeMoneyForm}
        {postDmPlaintext}
        onBalanceRefresh={refreshSummary}
        {peerWalletReady}
        onShareAddress={() => void shareAddress()}
      />
    </div>
  {:else if mode === 'share'}
    <div class="wallet-bar-section wallet-bar-share">
      <h3 class="wallet-bar-section-title">{$t('wallet.addressSharedTitle')}</h3>
      {#if viewedAddress}
        <p class="wallet-bar-share-label">{$t('wallet.yourAddress')}</p>
        <CopyableKeyPill value={viewedAddress} ariaLabel={$t('wallet.copyAddressToClipboard')} />
      {:else}
        <p class="wallet-bar-placeholder">{$t('wallet.addOrSelectWallet')}</p>
      {/if}
      <div class="wallet-bar-tips">
        <InfoTip text={$t('wallet.shareDoesNotMoveFunds')} ariaLabel={$t('wallet.shareDoesNotMoveFunds')} />
        <InfoTip text={$t('wallet.onlyThisAccountShared')} ariaLabel={$t('wallet.onlyThisAccountShared')} />
      </div>
      <button type="button" class="wallet-bar-btn wallet-bar-btn-primary" onclick={closeMoneyForm}>
        {$t('wallet.done')}
      </button>
    </div>
  {:else}
    <section class="wallet-bar-section" aria-labelledby="wallet-balance-heading">
      <div class="wallet-bar-section-head">
        <h3 id="wallet-balance-heading" class="wallet-bar-section-title">{$t('wallet.balanceTitle')}</h3>
        <RefreshIconButton
          disabled={summaryLoading}
          spinning={summaryLoading}
          ariaLabel={summaryLoading ? $t('wallet.refreshingBalances') : $t('wallet.refreshBalances')}
          onclick={refreshSummary}
        />
      </div>
      {#if summaryLoading && !summary}
        <WalletBalanceSkeleton />
      {:else if headline}
        {#if summaryError}
          <p class="wallet-bar-stale" role="status">
            {$t('wallet.couldNotRefreshBalances')}
            <span class="wallet-bar-stale-detail">{summaryError}</span>
          </p>
        {/if}
        <DmAmountPair
          network={headline.network}
          asset={headline.symbol}
          amountHuman={headline.balanceDecimal}
          decimals={headline.decimals}
        />
      {:else if summaryError}
        <p class="wallet-bar-error" role="alert">{summaryError}</p>
      {:else}
        <p class="wallet-bar-placeholder">{$t('wallet.noBalanceData')}</p>
      {/if}
    </section>

    <div class="wallet-bar-actions">
      <button
        type="button"
        class="wallet-bar-btn wallet-bar-btn-primary"
        onclick={() => {
          sendModalPrefill = null;
          mode = 'send';
        }}
      >
        {$t('wallet.send')}
      </button>
      <div class="wallet-bar-action-row">
        <button type="button" class="wallet-bar-btn wallet-bar-btn-secondary" onclick={() => (mode = 'request')}>
          {$t('wallet.request')}
        </button>
        <InfoTip
          text={$t('wallet.requestIsNotACharge', { values: { peerName: contactDisplayName } })}
          ariaLabel={$t('wallet.requestIsNotACharge', { values: { peerName: contactDisplayName } })}
        />
      </div>
      <div class="wallet-bar-action-row">
        <button
          type="button"
          class="wallet-bar-btn wallet-bar-btn-secondary"
          disabled={peerInfoRequestInFlight || !$currentUser}
          onclick={() => void shareAddress()}
        >
          {peerInfoRequestInFlight ? $t('wallet.sending') : $t('wallet.shareMyAddress')}
        </button>
        <InfoTip text={$t('wallet.shareDoesNotMoveFunds')} ariaLabel={$t('wallet.shareDoesNotMoveFunds')} />
      </div>
    </div>

    <details class="wallet-bar-details">
      <summary>{$t('wallet.details')}</summary>
      {#if viewedAddress}
        <AccountPicker accounts={squadAccounts} selectedId={selectedAccountId} onSelect={(id) => void selectAccount(id)} />
        <CopyableKeyPill value={viewedAddress} ariaLabel={$t('wallet.copyAddressToClipboard')} />
      {/if}
      {#if summary}
        <WalletBalanceList
          enabledChainIds={networkDropdownChainIds}
          {networkFilter}
          networks={networksForBalance}
          {summaryFetchedAtMs}
          {summaryLoading}
          onNetworkFilter={(next) => {
            networkFilter = next;
            saveNetworkFilter(WALLET_BAR_NETWORK_FILTER_PREFIX, next);
          }}
          onAddTokens={() => (importTokensModalOpen = true)}
        />
      {/if}
    </details>
  {/if}
</aside>
<WalletImportTokensModal
  open={importTokensModalOpen}
  accountNpub={accountNpub}
  ownerAddress={viewedAddress}
  enabledChainIds={networkDropdownChainIds}
  onClose={() => (importTokensModalOpen = false)}
  onSaved={() => {
    reloadWatchedRows();
    refreshSummary();
  }}
/>

<style>
  .wallet-bar {
    flex: 1;
    min-width: 0;
    width: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background-color: var(--bg-hover);
    box-sizing: border-box;
  }

  .wallet-bar-header {
    display: flex;
    align-items: center;
    padding: 14px 16px 0;
    flex-shrink: 0;
  }

  .wallet-bar-eyebrow {
    margin: 0;
    font-size: 0.6875rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .wallet-bar-title {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .wallet-bar-action-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .wallet-bar-action-row .wallet-bar-btn {
    flex: 1;
  }

  .wallet-bar-details {
    margin: 0 16px 16px;
    min-width: 0;
  }

  .wallet-bar-details summary {
    cursor: pointer;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--text-secondary);
  }

  .wallet-bar-share {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }

  .wallet-bar-share-label {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--text-secondary);
  }

  .wallet-bar-tips {
    display: flex;
    gap: 8px;
  }

  .wallet-bar-share .wallet-bar-btn {
    width: 100%;
  }

  .wallet-bar-section {
    padding: 16px;
    flex: 1;
    min-height: 0;
    overflow: auto;
  }

  .wallet-bar-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 8px;
  }

  .wallet-bar-section-head .wallet-bar-section-title {
    margin-bottom: 0;
  }

  .wallet-bar-section-title {
    margin: 0 0 8px;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--text-secondary);
  }

  .wallet-bar-stale {
    margin: 0 0 12px;
    padding: 8px 10px;
    font-size: 0.75rem;
    line-height: 1.4;
    color: var(--text-secondary);
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-radius: 6px;
  }

  .wallet-bar-stale-detail {
    display: block;
    margin-top: 4px;
    font-size: 0.6875rem;
    color: var(--text-muted);
  }

  .wallet-bar-error {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--error, #c44);
    line-height: 1.35;
  }

  .wallet-bar-placeholder {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--text-muted);
    line-height: 1.4;
  }

  .wallet-bar-actions {
    padding: 12px 16px 16px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex-shrink: 0;
    border-top: 1px solid var(--bg-elevated);
  }

  .wallet-bar-btn {
    width: 100%;
    padding: 10px 14px;
    font-size: 0.875rem;
    font-weight: 500;
    border-radius: 6px;
    border: none;
    cursor: pointer;
    font-family: inherit;
  }

  .wallet-bar-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .wallet-bar-btn-primary {
    background-color: var(--brand);
    color: var(--on-brand);
  }

  .wallet-bar-btn-secondary {
    background-color: var(--border);
    color: var(--text-primary);
  }
</style>
