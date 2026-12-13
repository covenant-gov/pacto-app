<script lang="ts">
  import { get } from 'svelte/store';
  import { t } from 'svelte-i18n';
  import { copyTextToClipboard } from '../../lib/utils/clipboard-copy';
  import { getWalletNetworkDisplayName, walletProductChainIds } from '../../lib/wallet/assets';
  import { DEFAULT_CHAIN_ID, type SupportedChainId } from '../../lib/wallet/chains';
  import { isFiatSettlementNetwork } from '../../lib/wallet/fiat-display';
  import { showToast } from '../../stores/toast';
  import Modal from '../ui/Modal.svelte';
  import WalletAddressQr from './WalletAddressQr.svelte';

  interface Props {
    open: boolean;
    address: string;
    onClose: () => void;
    enabledChainIds?: SupportedChainId[];
  }

  let {
    open,
    address,
    onClose,
    enabledChainIds = walletProductChainIds(),
  }: Props = $props();

  const titleId = 'wallet-receive-title';
  const descId = 'wallet-receive-desc';

  const chainsForUi = $derived(enabledChainIds.length > 0 ? enabledChainIds : walletProductChainIds());

  let chainId = $state<SupportedChainId>(DEFAULT_CHAIN_ID);
  let copied = $state(false);

  $effect(() => {
    if (chainsForUi.includes(chainId)) return;
    chainId = chainsForUi.find((id) => isFiatSettlementNetwork(id)) ?? chainsForUi[0] ?? DEFAULT_CHAIN_ID;
  });

  const testNetwork = $derived(!isFiatSettlementNetwork(chainId));
  const networkName = $derived(getWalletNetworkDisplayName(chainId));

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
    {#if testNetwork}
      <p class="receive-test" role="status">
        {$t('wallet.receiveTestFundsBanner', { values: { network: networkName } })}
      </p>
    {/if}
    <p id={descId} class="receive-desc">
      {$t('wallet.receiveOnlyNetwork', { values: { network: networkName } })}
    </p>

    <label class="receive-network">
      <span>{$t('wallet.networkLabel')}</span>
      <select bind:value={chainId} aria-label={$t('wallet.networkLabel')}>
        {#each chainsForUi as cid (cid)}
          <option value={cid}>
            {isFiatSettlementNetwork(cid)
              ? $t('wallet.networkOptionLive', { values: { network: getWalletNetworkDisplayName(cid) } })
              : $t('wallet.networkOptionTest', { values: { network: getWalletNetworkDisplayName(cid) } })}
          </option>
        {/each}
      </select>
    </label>

    <WalletAddressQr value={address.trim()} ariaLabel={$t('wallet.receiveQrAria')} />

    <div class="receive-address-row">
      <code class="receive-address">{address.trim()}</code>
      <button type="button" class="receive-copy" onclick={copyAddress}>
        {copied ? $t('wallet.copied') : $t('wallet.copy')}
      </button>
    </div>
  </Modal>
{/if}

<style>
  :global(.wallet-amount-modal) {
    max-width: min(540px, 90vw);
  }

  .receive-test {
    margin: 0 0 12px;
    padding: 10px 12px;
    border-radius: 8px;
    background: var(--warning-soft);
    color: var(--text-primary);
    font-size: 0.8125rem;
    line-height: 1.4;
  }

  .receive-desc {
    margin: 0 0 16px;
    font-size: 0.875rem;
    color: var(--text-secondary);
    line-height: 1.45;
  }

  .receive-network {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-bottom: 16px;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .receive-network select {
    padding: 10px 12px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--bg-hover);
    color: var(--text-primary);
    font-size: 0.9375rem;
    font-family: inherit;
    font-weight: 400;
    letter-spacing: 0;
    text-transform: none;
  }

  .receive-network select:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 1px;
  }

  .receive-address-row {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    flex-wrap: wrap;
    margin-top: 16px;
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
    min-height: 40px;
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

  .receive-copy:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }
</style>
