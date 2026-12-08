<script lang="ts">
  import { get } from 'svelte/store';
  import { t } from 'svelte-i18n';
  import Modal from '../ui/Modal.svelte';
  import { copyTextToClipboard } from '../../lib/utils/clipboard-copy';
  import { showToast } from '../../stores/toast';

  interface Props {
    open: boolean;
    address: string;
    onClose: () => void;
  }

  let { open, address, onClose }: Props = $props();

  const titleId = 'wallet-receive-title';
  const descId = 'wallet-receive-desc';

  let copied = $state(false);
  async function copyAddress() {
    const ok = await copyTextToClipboard(address.trim());
    if (!ok) {
      showToast(get(t)('wallet.couldNotCopyHash'));
      return;
    }
    copied = true;
    setTimeout(() => (copied = false), 2000);
  }
</script>

{#if open && address.trim()}
  <Modal {titleId} descriptionId={descId} {onClose} contentClass="wallet-amount-modal">
    <h2 id={titleId}>{$t('wallet.receiveTitle')}</h2>
    <p id={descId} class="receive-desc">
      {$t('wallet.receiveDesc')}
    </p>

    <div class="receive-address-row">
      <code class="receive-address">{address.trim()}</code>
      <button type="button" class="receive-copy" onclick={copyAddress}>{copied ? $t('wallet.copied') : $t('wallet.copy')}</button>
    </div>
  </Modal>
{/if}

<style>
  :global(.wallet-amount-modal) {
    max-width: min(540px, 90vw);
  }

  .receive-desc {
    margin: 0 0 20px;
    font-size: 0.875rem;
    color: var(--text-secondary);
    line-height: 1.45;
  }

  .receive-address-row {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    flex-wrap: wrap;
  }

  .receive-address {
    flex: 1;
    min-width: 0;
    margin: 0;
    padding: 10px 12px;
    font-size: 0.8125rem;
    line-height: 1.45;
    word-break: break-all;
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-radius: 8px;
    color: var(--text-primary);
    font-family: ui-monospace, monospace;
  }

  .receive-copy {
    flex-shrink: 0;
    padding: 10px 14px;
    font-size: 0.875rem;
    font-weight: 500;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--bg-hover);
    color: var(--text-primary);
    cursor: pointer;
    font-family: inherit;
  }

  .receive-copy:hover {
    border-color: var(--text-muted);
  }
</style>
