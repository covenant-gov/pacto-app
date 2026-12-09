<script lang="ts">
  import { t } from 'svelte-i18n';
  import type { WalletTxAnnouncementPayload } from '../../lib/wallet/dm-messages';
  import { getWalletNetworkDisplayName } from '../../lib/wallet/assets';
  import { copyTextToClipboard } from '../../lib/wallet/clipboard-copy';
  import { showToast } from '../../stores/toast';
  import { shortEvmAddress } from '../../lib/governance/hats-tree-annotations';
  import VerifyTxButton from '../ui/VerifyTxButton.svelte';
  import CopyIconButton from '../ui/CopyIconButton.svelte';
  import DmAmountPair from './DmAmountPair.svelte';

  interface Props {
    payload: WalletTxAnnouncementPayload;
    /** DM counterparty display name (thread peer). */
    peerDisplayName: string;
    /** True when the signed-in user posted this announcement (`from_npub`). */
    viewerIsSender: boolean;
    /** Pending on-chain confirmation (optimistic outbound). */
    pending?: boolean;
    /** Send or confirmation failed. */
    failed?: boolean;
  }

  let { payload, peerDisplayName, viewerIsSender, pending = false, failed = false }: Props = $props();

  const networkLabel = $derived(getWalletNetworkDisplayName(payload.network));
  const badgeLabel = $derived(
    failed ? $t('wallet.transferFailed') : pending ? $t('wallet.transferPending') : $t('wallet.transferConfirmed')
  );
  const iconGlyph = $derived(failed ? '!' : pending ? '…' : '✓');
  const fromAddr = $derived(payload.from_evm_address.trim());
  const fromAddrShort = $derived(shortEvmAddress(fromAddr));
  const toAddrShort = $derived(
    payload.to_evm_address ? shortEvmAddress(payload.to_evm_address.trim()) : '',
  );

  async function copyHash() {
    const ok = await copyTextToClipboard(payload.tx_hash);
    showToast(ok ? $t('wallet.txHashCopied') : $t('wallet.couldNotCopyHash'));
  }
</script>

<div
  class="wallet-tx-announce-card"
  class:wallet-tx-announce-pending={pending}
  class:wallet-tx-announce-failed={failed}
  role="article"
>
  <div class="wallet-tx-announce-icon" aria-hidden="true">{iconGlyph}</div>
  <div class="wallet-tx-announce-body">
    <p class="wallet-tx-announce-badge">{badgeLabel}</p>
    <p class="wallet-tx-announce-title">
      {viewerIsSender ? $t('wallet.youTransferred') : $t('wallet.peerTransferred', { values: { peerName: peerDisplayName } })}
      {viewerIsSender ? $t('wallet.toPeer', { values: { peerName: peerDisplayName } }) : $t('wallet.toYou')}
    </p>
    <DmAmountPair network={payload.network} asset={payload.asset} amountHuman={payload.amount} />
    <p class="wallet-tx-announce-subtitle">
      {#if !viewerIsSender && toAddrShort}
        {$t('wallet.announcementReceivedAt', { values: { networkLabel, toAddrShort } })}
      {:else}
        {$t('wallet.announcementSubtitle', { values: { networkLabel, fromAddrShort } })}
      {/if}
    </p>
    <div class="wallet-tx-announce-hash-row">
      <p class="wallet-tx-announce-hash" title={payload.tx_hash}>
        {payload.tx_hash.slice(0, 10)}…{payload.tx_hash.slice(-8)}
      </p>
      <CopyIconButton ariaLabel={$t('wallet.copyFullTransactionHash')} onclick={copyHash} />
    </div>
    <VerifyTxButton
      chainId={payload.network}
      txHash={payload.tx_hash}
      variant="button"
      className="wallet-tx-announce-verify"
    />
  </div>
</div>

<style>
  .wallet-tx-announce-card {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    margin: 8px 16px;
    padding: 12px 14px;
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-radius: 8px;
    max-width: 380px;
    border-left: 3px solid var(--success);
  }

  .wallet-tx-announce-pending {
    border-left-color: var(--warning);
  }

  .wallet-tx-announce-pending .wallet-tx-announce-badge,
  .wallet-tx-announce-pending .wallet-tx-announce-icon {
    color: var(--warning);
  }

  .wallet-tx-announce-failed {
    border-left-color: var(--danger);
  }

  .wallet-tx-announce-failed .wallet-tx-announce-badge,
  .wallet-tx-announce-failed .wallet-tx-announce-icon {
    color: var(--danger);
  }

  .wallet-tx-announce-icon {
    flex-shrink: 0;
    width: 36px;
    height: 36px;
    border-radius: 8px;
    background: var(--bg-hover);
    color: var(--success);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 1.25rem;
    font-weight: 700;
  }

  .wallet-tx-announce-body {
    flex: 1;
    min-width: 0;
  }

  .wallet-tx-announce-badge {
    margin: 0 0 2px 0;
    font-size: 0.6875rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--success);
  }

  .wallet-tx-announce-title {
    margin: 0 0 4px;
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--text-primary);
    line-height: 1.35;
  }

  .wallet-tx-announce-subtitle {
    margin: 0 0 6px 0;
    font-size: 0.75rem;
    color: var(--text-muted);
  }

  .wallet-tx-announce-hash-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin: 0 0 8px 0;
  }

  .wallet-tx-announce-hash {
    margin: 0;
    font-size: 0.75rem;
    font-family: ui-monospace, monospace;
    color: var(--text-secondary);
    word-break: break-all;
    flex: 1;
    min-width: 0;
  }

  .wallet-tx-announce-body :global(.wallet-tx-announce-verify) {
    margin-top: 4px;
  }
</style>
