<script lang="ts">
  import { t, locale } from 'svelte-i18n';
  import { WALLET_PEER_INFO_REMIND_COOLDOWN_MS } from '../../lib/wallet/dm-wallet-requests';

  /**
   * Thread card for private wallet-address exchange (request / grant / decline).
   * Structured content is still parsed for persistence; this is the human-visible summary.
   */
  interface Props {
    variant: 'request-in' | 'request-out' | 'grant-in' | 'grant-out' | 'decline-in' | 'decline-out';
    peerName: string;
    /** For request cards. */
    status?: 'pending' | 'accepted' | 'declined';
    accepting?: boolean;
    count?: number;
    /** Newest first, ms. */
    sentAt?: number[];
    /** Later of the last request and the last remind. Pending outbound only. */
    remindLastAt?: number | null;
    onAccept?: (() => void) | undefined;
    onDecline?: (() => void) | undefined;
    onCancel?: (() => void) | undefined;
    onRemind?: (() => void) | undefined;
    onMute?: (() => void) | undefined;
  }

  let {
    variant,
    peerName,
    status = 'pending',
    accepting = false,
    count = 1,
    sentAt = [],
    remindLastAt = null,
    onAccept = undefined,
    onDecline = undefined,
    onCancel = undefined,
    onRemind = undefined,
    onMute = undefined,
  }: Props = $props();

  let now = $state(Date.now());
  let showAll = $state(false);

  $effect(() => {
    if (remindLastAt == null) return;
    const id = setInterval(() => {
      now = Date.now();
    }, 30_000);
    return () => clearInterval(id);
  });

  const remindRemainingMs = $derived(
    remindLastAt == null ? 0 : Math.max(0, remindLastAt + WALLET_PEER_INFO_REMIND_COOLDOWN_MS - now),
  );
  const remindMinutes = $derived(Math.max(1, Math.ceil(remindRemainingMs / 60_000)));

  function clock(at: number): string {
    if (!at) return '';
    return new Date(at).toLocaleTimeString($locale ?? undefined, { hour: 'numeric', minute: '2-digit' });
  }

  const title = $derived.by(() => {
    switch (variant) {
      case 'request-in':
        if (status === 'accepted') return $t('wallet.peerRequestInTitle');
        if (status === 'declined') return $t('wallet.peerRequestDeclinedTitle');
        return count > 1
          ? $t('wallet.peerRequestInCount', { values: { peerName, count } })
          : $t('wallet.peerRequestInWants', { values: { peerName } });
      case 'request-out':
        if (status === 'declined') return $t('wallet.peerRequestCancelledTitle');
        if (status === 'accepted') return $t('wallet.peerRequestOutTitle');
        return count > 1
          ? $t('wallet.peerRequestOutCount', { values: { count } })
          : $t('wallet.peerRequestOutTitle');
      case 'grant-in':
        return $t('wallet.peerGrantInTitle');
      case 'grant-out':
        return $t('wallet.peerGrantOutTitle');
      case 'decline-in':
        return $t('wallet.peerDeclineInTitle');
      case 'decline-out':
        return $t('wallet.peerDeclineOutTitle');
      default:
        return $t('wallet.walletTitle');
    }
  });

  const body = $derived.by(() => {
    switch (variant) {
      case 'request-in':
        if (status === 'accepted') return $t('wallet.peerRequestAcceptedBody', { values: { peerName } });
        if (status === 'declined') return $t('wallet.peerRequestDeclinedBody', { values: { peerName } });
        if (count > 1 && sentAt.length >= 2) {
          return $t('wallet.peerRequestInPending', {
            values: { count, peerName, from: clock(sentAt[sentAt.length - 1]), to: clock(sentAt[0]) },
          });
        }
        return $t('wallet.peerRequestInBody', { values: { peerName } });
      case 'request-out':
        if (status === 'declined') return $t('wallet.peerRequestCancelledBody', { values: { peerName } });
        if (status === 'pending' && sentAt[0]) {
          return $t('wallet.peerRequestOutPending', { values: { peerName, time: clock(sentAt[0]) } });
        }
        return $t('wallet.peerRequestOutBody', { values: { peerName } });
      case 'grant-in':
        return $t('wallet.peerGrantInBody', { values: { peerName } });
      case 'grant-out':
        return $t('wallet.peerGrantOutBody', { values: { peerName } });
      case 'decline-in':
        return $t('wallet.peerDeclineInBody', { values: { peerName } });
      case 'decline-out':
        return $t('wallet.peerDeclineOutBody', { values: { peerName } });
      default:
        return '';
    }
  });

  const collapsed = $derived(variant === 'request-in' && (status === 'accepted' || status === 'declined'));
</script>

<div class="wpeer-card" class:collapsed role="article">
  <div class="wpeer-icon" aria-hidden="true">◈</div>
  <div class="wpeer-body">
    <p class="wpeer-title">{title}</p>
    {#if !collapsed || variant !== 'request-in'}
      <p class="wpeer-text">{body}</p>
    {/if}
    {#if variant === 'request-out' && status === 'pending'}
      {#if showAll && sentAt.length > 1}
        <ul class="wpeer-times">
          {#each sentAt as at, i (at + '-' + i)}
            <li>{$t('wallet.requestSentAt', { values: { n: sentAt.length - i, time: clock(at) } })}</li>
          {/each}
        </ul>
      {/if}
      <div class="wpeer-actions">
        <button type="button" class="wpeer-btn wpeer-decline" onclick={() => onCancel?.()}>
          {$t('wallet.cancelRequest')}
        </button>
        {#if count > 1}
          <button type="button" class="wpeer-btn" onclick={() => (showAll = !showAll)}>
            {showAll ? $t('wallet.hideRequests') : $t('wallet.showAllRequests', { values: { count } })}
          </button>
        {/if}
        <button
          type="button"
          class="wpeer-btn"
          disabled={remindRemainingMs > 0}
          onclick={() => onRemind?.()}
        >
          {remindRemainingMs > 0
            ? $t('wallet.remindIn', { values: { minutes: remindMinutes } })
            : $t('wallet.remindPeer', { values: { peerName } })}
        </button>
      </div>
    {:else if variant === 'request-in'}
      {#if status === 'accepted'}
        <p class="wpeer-status wpeer-ok" aria-live="polite">{$t('wallet.accepted')}</p>
      {:else if status === 'declined'}
        <p class="wpeer-status wpeer-no" aria-live="polite">{$t('wallet.declined')}</p>
      {:else}
        <div class="wpeer-actions">
          <button
            type="button"
            class="wpeer-btn wpeer-accept"
            disabled={accepting}
            onclick={() => onAccept?.()}
          >
            {accepting ? $t('wallet.accepting') : $t('wallet.accept')}
          </button>
          <button
            type="button"
            class="wpeer-btn wpeer-decline"
            disabled={accepting}
            onclick={() => onDecline?.()}
          >
            {$t('wallet.decline')}
          </button>
          <button type="button" class="wpeer-btn" onclick={() => onMute?.()}>
            {$t('wallet.muteThese')}
          </button>
        </div>
      {/if}
    {/if}
  </div>
</div>

<style>
  .wpeer-card {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    margin: 8px 16px;
    padding: 12px 14px;
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-radius: 8px;
    max-width: 380px;
    border-left: 3px solid var(--brand);
  }

  .wpeer-card.collapsed {
    align-items: center;
    padding: 8px 14px;
  }

  .wpeer-icon {
    flex-shrink: 0;
    width: 36px;
    height: 36px;
    border-radius: 8px;
    background: var(--bg-panel);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 1rem;
    color: var(--text-primary);
  }

  .wpeer-body {
    flex: 1;
    min-width: 0;
  }

  .wpeer-title {
    margin: 0 0 6px;
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .wpeer-text {
    margin: 0 0 10px;
    font-size: 0.8125rem;
    line-height: 1.45;
    color: var(--text-secondary);
  }

  .wpeer-times {
    margin: 0 0 10px;
    padding: 0;
    list-style: none;
    font-size: 0.75rem;
    color: var(--text-muted);
  }

  .wpeer-actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .wpeer-btn {
    padding: 6px 12px;
    border-radius: 6px;
    font-size: 0.8125rem;
    font-weight: 500;
    cursor: pointer;
    border: 1px solid var(--border);
    background: var(--bg-panel);
    color: var(--text-primary);
  }

  .wpeer-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .wpeer-accept {
    background: var(--brand);
    color: var(--on-brand);
    border-color: transparent;
  }

  .wpeer-decline {
    background: transparent;
  }

  .wpeer-status {
    margin: 0;
    font-size: 0.75rem;
    font-weight: 500;
  }

  .wpeer-ok {
    color: var(--success);
  }

  .wpeer-no {
    color: var(--text-secondary);
  }
</style>
