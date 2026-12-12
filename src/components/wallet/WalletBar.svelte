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
  import CopyableKeyPill from '../ui/CopyableKeyPill.svelte';
  import X from '@lucide/svelte/icons/x';
  import DmWalletHome from '../dm/DmWalletHome.svelte';
  import { getProfileAvatarSrc } from '../../lib/utils/profile';
  import { backendDmMessages, closeWalletSidebar } from '../../stores/dm';
  import { openAccountWallet } from '../../stores/navigation';
  import { recentDmWalletActivity } from '../../lib/wallet/dm-wallet-activity';
  import {
    outboundPeerInfoPending,
    peerInfoRemindLastAt,
    pendingOutboundPayments,
  } from '../../lib/wallet/dm-wallet-requests';
  import {
    formatWalletPeerInfoDecline,
    formatWalletTxRequestCancel,
  } from '../../lib/wallet/dm-messages';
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
    acceptedWalletPeerInfoRequestMessageIds,
    declinedWalletPeerInfoRequestMessageIds,
    type WalletSendPrefillPayload,
  } from '../../stores/app';
  import WalletTransferStubModal from './WalletTransferStubModal.svelte';
  import WalletImportTokensModal from './WalletImportTokensModal.svelte';
  import InfoTip from '../ui/InfoTip.svelte';
  import { dmHeadlineAsset } from '../../lib/wallet/dm-amount-price';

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
      messages: get(backendDmMessages)[peerNpub] ?? [],
      getMyEvmAddress: async () =>
        (await getActiveEvmSignerAddress())?.trim() || (await getEvmAddress())?.trim() || '',
    });
    if (npub !== peerNpub) return;
    if (result.ok) {
      showToast(tFn('wallet.requestSent'));
      return;
    }
    if (result.code === 'pending') {
      showToast(tFn('wallet.requestAlreadySent'));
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
    if (infoPending) {
      showToast(tFn('wallet.requestAlreadySent'));
      return;
    }
    mode = 'share';
    if (!peerWalletReady) await sendWalletInfoRequest();
  }

  const headline = $derived(summary ? dmHeadlineAsset(networksForBalance) : null);
  const peerAvatarSrc = $derived(getProfileAvatarSrc(contactProfile));
  const threadMessages = $derived($backendDmMessages[npub] ?? []);
  const recentActivity = $derived(
    recentDmWalletActivity(threadMessages, $currentUser?.npub ?? null),
  );
  const infoGroupOptions = $derived({
    acceptedMessageIds: $acceptedWalletPeerInfoRequestMessageIds,
    declinedMessageIds: $declinedWalletPeerInfoRequestMessageIds,
  });
  const infoPending = $derived(outboundPeerInfoPending(threadMessages, infoGroupOptions));
  const openPayments = $derived(pendingOutboundPayments(threadMessages));
  const remindLastAt = $derived(infoPending ? peerInfoRemindLastAt(threadMessages, infoPending) : null);

  async function postWalletPlain(json: string): Promise<boolean> {
    const post = postDmPlaintext;
    if (!post) {
      showToast(tFn('wallet.useDesktopAppForRequest'));
      return false;
    }
    return post(json);
  }

  async function cancelInfoRequest() {
    const group = infoPending;
    if (!group) return;
    const ok = await postWalletPlain(formatWalletPeerInfoDecline({ request_id: group.newestRequestId }));
    if (!ok) showToast(tFn('wallet.couldNotSendRequestShort'));
  }

  async function cancelPaymentRequest(requestId: string) {
    const ok = await postWalletPlain(formatWalletTxRequestCancel({ request_id: requestId }));
    if (!ok) showToast(tFn('wallet.couldNotSendRequestShort'));
  }

  async function cancelAllPending() {
    if (infoPending) await cancelInfoRequest();
    for (const row of openPayments) {
      await cancelPaymentRequest(row.requestId);
    }
  }
</script>

<aside id="wallet-bar" class="wallet-bar" aria-label={$t('wallet.walletTitle')}>
  <div class="wallet-bar-header">
    <div class="wallet-bar-heading">
      <p class="wallet-bar-eyebrow">{$t('wallet.moneyEyebrow')}</p>
      <h2 class="wallet-bar-title">{$t('wallet.withPeer', { values: { peerName: contactDisplayName } })}</h2>
    </div>
    <button
      type="button"
      class="wallet-bar-close"
      aria-label={$t('messaging.dm.wallet.closeDrawer')}
      onclick={closeWalletSidebar}
    >
      <X class="size-4" aria-hidden="true" />
    </button>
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
      <div class="wallet-bar-section-head">
        <h3 class="wallet-bar-section-title">{$t('wallet.addressSharedTitle')}</h3>
        <div class="wallet-bar-share-tips">
          <InfoTip text={$t('wallet.shareAddressTip')} ariaLabel={$t('wallet.shareAddressTip')} />
          <InfoTip text={$t('wallet.shareEverydayOnly')} ariaLabel={$t('wallet.shareEverydayOnly')} />
        </div>
      </div>
      {#if viewedAddress}
        <p class="wallet-bar-share-label">{$t('wallet.yourAddress')}</p>
        <CopyableKeyPill value={viewedAddress} ariaLabel={$t('wallet.copyAddressToClipboard')} />
      {:else}
        <p class="wallet-bar-placeholder">{$t('wallet.addOrSelectWallet')}</p>
      {/if}
      <button type="button" class="wallet-bar-btn wallet-bar-btn-primary" onclick={closeMoneyForm}>
        {$t('wallet.done')}
      </button>
    </div>
  {:else}
    <DmWalletHome
      {npub}
      avatarSrc={peerAvatarSrc}
      {headline}
      {summaryLoading}
      {summaryError}
      hasSummary={summary != null}
      accounts={squadAccounts}
      {selectedAccountId}
      onSelectAccount={(id) => void selectAccount(id)}
      onRefresh={refreshSummary}
      onSend={() => {
        sendModalPrefill = null;
        mode = 'send';
      }}
      onRequest={() => (mode = 'request')}
      onShare={() => void shareAddress()}
      shareDisabled={peerInfoRequestInFlight || !$currentUser || infoPending != null}
      shareBusy={peerInfoRequestInFlight}
      sharePending={infoPending != null}
      {remindLastAt}
      pendingInfo={infoPending
        ? { count: infoPending.count, at: infoPending.lastAt }
        : null}
      pendingPayments={openPayments}
      onCancelInfo={() => void cancelInfoRequest()}
      onCancelPayment={(requestId) => void cancelPaymentRequest(requestId)}
      onCancelAll={() => void cancelAllPending()}
      peerName={contactDisplayName}
      activity={recentActivity}
      onShowAll={openAccountWallet}
    >
      {#snippet details()}
        {#if viewedAddress}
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
      {/snippet}
    </DmWalletHome>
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
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
    padding: 14px 16px 0;
    flex-shrink: 0;
  }

  .wallet-bar-heading {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .wallet-bar-close {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .wallet-bar-close:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .wallet-bar-close:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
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

  .wallet-bar-share {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }

  .wallet-bar-share-tips {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .wallet-bar-share-label {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--text-secondary);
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

  .wallet-bar-placeholder {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--text-muted);
    line-height: 1.4;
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
</style>
