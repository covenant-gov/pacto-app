<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t, locale } from 'svelte-i18n';
  import {
    WALLET_PEER_INFO_REMIND_COOLDOWN_MS,
    type PendingPaymentRequest,
  } from '../../lib/wallet/dm-wallet-requests';
  import VerifiedName from '../profile/VerifiedName.svelte';
  import AccountPicker from '../wallet/AccountPicker.svelte';
  import DmAmountPair from '../wallet/DmAmountPair.svelte';
  import InfoTip from '../ui/InfoTip.svelte';
  import RefreshIconButton from '../ui/RefreshIconButton.svelte';
  import WalletBalanceSkeleton from '../wallet/WalletBalanceSkeleton.svelte';
  import type { EvmAccountRow } from '../../lib/wallet/evm-accounts';
  import type { DmHeadlineAsset } from '../../lib/wallet/dm-amount-price';
  import {
    dmNetworkLabelKey,
    type DmWalletActivityRow,
  } from '../../lib/wallet/dm-wallet-activity';

  let {
    npub,
    avatarSrc = null,
    headline = null,
    summaryLoading = false,
    summaryError = null,
    hasSummary = false,
    accounts,
    selectedAccountId,
    onSelectAccount,
    onRefresh,
    onSend,
    onRequest,
    onShare,
    shareDisabled = false,
    shareBusy = false,
    sharePending = false,
    remindLastAt = null,
    pendingInfo = null,
    pendingPayments = [],
    onCancelInfo = () => {},
    onCancelPayment = () => {},
    onCancelAll = () => {},
    peerName,
    activity,
    onShowAll,
    details,
  }: {
    npub: string;
    avatarSrc?: string | null;
    headline?: DmHeadlineAsset | null;
    summaryLoading?: boolean;
    summaryError?: string | null;
    hasSummary?: boolean;
    accounts: EvmAccountRow[];
    selectedAccountId: string;
    onSelectAccount: (id: string) => void;
    onRefresh: () => void;
    onSend: () => void;
    onRequest: () => void;
    onShare: () => void;
    shareDisabled?: boolean;
    shareBusy?: boolean;
    sharePending?: boolean;
    remindLastAt?: number | null;
    pendingInfo?: { count: number; at: number } | null;
    pendingPayments?: PendingPaymentRequest[];
    onCancelInfo?: () => void;
    onCancelPayment?: (requestId: string) => void;
    onCancelAll?: () => void;
    peerName: string;
    activity: DmWalletActivityRow[];
    onShowAll: () => void;
    details?: Snippet;
  } = $props();

  const initial = $derived((peerName.trim().charAt(0) || '?').toUpperCase());
  let now = $state(Date.now());

  $effect(() => {
    if (!sharePending) return;
    const id = setInterval(() => {
      now = Date.now();
    }, 30_000);
    return () => clearInterval(id);
  });

  const remindRemainingMs = $derived(
    remindLastAt == null ? 0 : Math.max(0, remindLastAt + WALLET_PEER_INFO_REMIND_COOLDOWN_MS - now),
  );
  const remindMinutes = $derived(Math.max(1, Math.ceil(remindRemainingMs / 60_000)));
  const pendingCount = $derived((pendingInfo ? 1 : 0) + pendingPayments.length);

  function clock(at: number): string {
    if (!at) return '';
    return new Date(at).toLocaleTimeString($locale ?? undefined, { hour: 'numeric', minute: '2-digit' });
  }

  function truncateNpub(n: string): string {
    if (n.length <= 16) return n;
    return n.slice(0, 8) + '…' + n.slice(-4);
  }
</script>

<div class="dm-wallet-home">
  <div class="dm-wallet-peer">
    <div class="dm-wallet-peer-avatar" aria-hidden="true">
      {#if avatarSrc}
        <img src={avatarSrc} alt="" />
      {:else}
        <span>{initial}</span>
      {/if}
    </div>
    <div class="dm-wallet-peer-copy">
      <div class="dm-wallet-peer-name">
        <VerifiedName {npub} />
      </div>
      <p class="dm-wallet-peer-npub">{truncateNpub(npub)}</p>
    </div>
  </div>

  <section class="dm-wallet-balance" aria-labelledby="wallet-balance-heading">
    <div class="dm-wallet-balance-head">
      <h3 id="wallet-balance-heading" class="dm-wallet-balance-title">{$t('wallet.balanceTitle')}</h3>
      <div class="dm-wallet-balance-tools">
        <AccountPicker {accounts} selectedId={selectedAccountId} onSelect={onSelectAccount} />
        <RefreshIconButton
          disabled={summaryLoading}
          spinning={summaryLoading}
          ariaLabel={summaryLoading ? $t('wallet.refreshingBalances') : $t('wallet.refreshBalances')}
          onclick={onRefresh}
        />
      </div>
    </div>
    {#if summaryLoading && !hasSummary}
      <WalletBalanceSkeleton />
    {:else if headline}
      {#if summaryError}
        <p class="dm-wallet-stale" role="status">
          {$t('wallet.couldNotRefreshBalances')}
          <span class="dm-wallet-stale-detail">{summaryError}</span>
        </p>
      {/if}
      <p class="dm-wallet-network">{$t(dmNetworkLabelKey(headline.network))}</p>
      <DmAmountPair
        layout="fiat"
        network={headline.network}
        asset={headline.symbol}
        amountHuman={headline.balanceDecimal}
        decimals={headline.decimals}
      />
    {:else if summaryError}
      <p class="dm-wallet-error" role="alert">{summaryError}</p>
    {:else}
      <p class="dm-wallet-placeholder">{$t('wallet.noBalanceData')}</p>
    {/if}
  </section>

  <div class="dm-wallet-actions">
    <button type="button" class="dm-wallet-btn dm-wallet-btn-primary" onclick={onSend}>
      {$t('wallet.send')}
    </button>
    <div class="dm-wallet-action-row">
      <button type="button" class="dm-wallet-btn" onclick={onRequest}>
        {$t('wallet.request')}
      </button>
      <InfoTip
        text={$t('wallet.requestIsNotACharge', { values: { peerName } })}
        ariaLabel={$t('wallet.requestIsNotACharge', { values: { peerName } })}
      />
    </div>
    <div class="dm-wallet-action-row">
      <button type="button" class="dm-wallet-btn" disabled={shareDisabled || sharePending} onclick={onShare}>
        {sharePending
          ? $t('wallet.requestAlreadySent')
          : shareBusy
            ? $t('wallet.sending')
            : $t('wallet.shareMyAddress')}
      </button>
      <InfoTip text={$t('wallet.shareAddressTip')} ariaLabel={$t('wallet.shareAddressTip')} />
    </div>
    {#if sharePending}
      <p class="dm-wallet-placeholder">
        {remindRemainingMs > 0
          ? $t('wallet.remindIn', { values: { minutes: remindMinutes } })
          : $t('wallet.remindAvailable')}
      </p>
    {/if}
  </div>

  <section class="dm-wallet-pending" aria-labelledby="dm-wallet-pending-heading">
    <div class="dm-wallet-recent-head">
      <h3 id="dm-wallet-pending-heading">
        {$t('wallet.pendingWithPeer', { values: { peerName } })}
        <span class="dm-wallet-pending-count">{pendingCount}</span>
      </h3>
      {#if pendingCount > 0}
        <button type="button" class="dm-wallet-show-all" onclick={onCancelAll}>
          {$t('wallet.cancelAll')}
        </button>
      {/if}
    </div>
    {#if pendingCount === 0}
      <p class="dm-wallet-placeholder">{$t('wallet.nothingPending')}</p>
    {:else}
      <ul class="dm-wallet-activity">
        {#if pendingInfo}
          <li class="dm-wallet-activity-row">
            <span>{$t('wallet.pendingInfoRow', { values: { count: pendingInfo.count } })}</span>
            <span class="dm-wallet-activity-state">{clock(pendingInfo.at)}</span>
            <button type="button" class="dm-wallet-show-all" onclick={onCancelInfo}>{$t('wallet.cancel')}</button>
          </li>
        {/if}
        {#each pendingPayments as row (row.messageId)}
          <li class="dm-wallet-activity-row">
            <span>
              {$t('wallet.pendingPaymentRow', { values: { amount: row.amount, asset: row.asset } })}
            </span>
            <span class="dm-wallet-activity-state">{clock(row.at)}</span>
            <button type="button" class="dm-wallet-show-all" onclick={() => onCancelPayment(row.requestId)}>
              {$t('wallet.cancel')}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <section class="dm-wallet-recent" aria-labelledby="dm-wallet-recent-heading">
    <div class="dm-wallet-recent-head">
      <h3 id="dm-wallet-recent-heading">
        {$t('wallet.recentWithPeer', { values: { peerName } })}
      </h3>
      <button type="button" class="dm-wallet-show-all" onclick={onShowAll}>
        {$t('wallet.showAllActivity')}
      </button>
    </div>
    {#if activity.length === 0}
      <p class="dm-wallet-placeholder">{$t('wallet.noRecentActivity')}</p>
    {:else}
      <ul class="dm-wallet-activity">
        {#each activity as row (row.id)}
          <li class="dm-wallet-activity-row">
            <span class="dm-wallet-activity-dir">
              {$t(row.direction === 'sent' ? 'wallet.activitySent' : 'wallet.activityReceived')}
            </span>
            <DmAmountPair network={row.network} asset={row.asset} amountHuman={row.amount} />
            <span class="dm-wallet-activity-state">
              {$t(row.pending ? 'wallet.activityPending' : 'wallet.activityConfirmed')}
            </span>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  {#if details}
    <details class="dm-wallet-details">
      <summary>{$t('wallet.details')}</summary>
      <div class="dm-wallet-details-body">
        {@render details()}
      </div>
    </details>
  {/if}
</div>

<style>
  .dm-wallet-home {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 16px;
    min-width: 0;
    flex: 1;
    min-height: 0;
    overflow: auto;
  }

  .dm-wallet-peer {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    padding: 10px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--bg-elevated);
  }

  .dm-wallet-peer-avatar {
    flex: none;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    overflow: hidden;
    background: var(--brand);
    color: var(--on-brand);
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 600;
  }

  .dm-wallet-peer-avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .dm-wallet-peer-copy {
    min-width: 0;
  }

  .dm-wallet-peer-name {
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .dm-wallet-peer-npub {
    margin: 2px 0 0;
    font-size: 0.75rem;
    color: var(--text-muted);
  }

  .dm-wallet-balance-head,
  .dm-wallet-recent-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .dm-wallet-balance-tools {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .dm-wallet-balance-title,
  .dm-wallet-recent-head h3 {
    margin: 0;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--text-secondary);
  }

  .dm-wallet-network {
    margin: 8px 0 2px;
    font-size: 0.75rem;
    color: var(--text-muted);
  }

  .dm-wallet-actions {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .dm-wallet-action-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .dm-wallet-action-row .dm-wallet-btn {
    flex: 1;
  }

  .dm-wallet-btn {
    width: 100%;
    padding: 8px 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-elevated);
    color: var(--text-primary);
    font: inherit;
    font-size: 0.875rem;
    cursor: pointer;
  }

  .dm-wallet-btn:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .dm-wallet-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .dm-wallet-btn-primary {
    background: var(--brand);
    border-color: var(--brand);
    color: var(--on-brand);
  }

  .dm-wallet-btn-primary:hover:not(:disabled) {
    background: var(--brand-hover);
  }

  .dm-wallet-pending-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 1.25rem;
    margin-left: 6px;
    padding: 0 6px;
    border-radius: 999px;
    background: var(--bg-hover);
    color: var(--text-secondary);
    font-size: 0.6875rem;
  }

  .dm-wallet-show-all {
    flex: none;
    padding: 0;
    border: none;
    background: none;
    color: var(--brand);
    font: inherit;
    font-size: 0.75rem;
    cursor: pointer;
  }

  .dm-wallet-activity {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .dm-wallet-activity-row {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 6px 10px;
    min-width: 0;
    font-size: 0.8125rem;
    color: var(--text-secondary);
  }

  .dm-wallet-activity-dir {
    font-weight: 600;
    color: var(--text-primary);
  }

  .dm-wallet-activity-state {
    margin-left: auto;
    color: var(--text-muted);
    font-size: 0.75rem;
  }

  .dm-wallet-placeholder,
  .dm-wallet-error,
  .dm-wallet-stale {
    margin: 8px 0 0;
    font-size: 0.8125rem;
    color: var(--text-muted);
  }

  .dm-wallet-error {
    color: var(--danger);
  }

  .dm-wallet-stale-detail {
    display: block;
    margin-top: 2px;
  }

  .dm-wallet-details {
    min-width: 0;
  }

  .dm-wallet-details summary {
    cursor: pointer;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--text-secondary);
  }

  .dm-wallet-details-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 8px;
    min-width: 0;
  }
</style>
