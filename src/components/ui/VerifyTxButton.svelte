<script lang="ts">
  import {
    explorerTxVerifyLabel,
    getExplorerTxUrl,
  } from '../../lib/wallet/assets';
  import type { SupportedChainId } from '../../lib/wallet/chains';
  import { openExternalUrl } from '../../lib/utils/open-external';

  let {
    chainId,
    txHash,
    variant = 'link',
    className = '',
  }: {
    chainId: SupportedChainId;
    txHash: string;
    /** `link` = inline underline; `button` = brand fill control. */
    variant?: 'link' | 'button';
    className?: string;
  } = $props();

  let hash = $derived(txHash.trim());
  let url = $derived(hash ? getExplorerTxUrl(chainId, hash) : null);
  let label = $derived(explorerTxVerifyLabel(chainId));

  function onVerify() {
    if (!url) return;
    void openExternalUrl(url);
  }
</script>

{#if url}
  <button
    type="button"
    class="verify-tx-btn verify-tx-btn--{variant} {className}"
    aria-label={label}
    title={url}
    onclick={onVerify}
  >
    {label}
  </button>
{/if}

<style>
  .verify-tx-btn {
    font-family: inherit;
    cursor: pointer;
  }

  .verify-tx-btn--link {
    display: inline;
    margin: 0;
    padding: 0;
    border: none;
    background: none;
    color: var(--brand);
    font-size: inherit;
    font-weight: inherit;
    text-decoration: underline;
  }

  .verify-tx-btn--link:hover {
    color: var(--brand-hover);
  }

  .verify-tx-btn--link:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .verify-tx-btn--button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin: 0;
    padding: 8px 14px;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--on-brand);
    background: var(--brand);
    border: none;
    border-radius: 8px;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
  }

  .verify-tx-btn--button:hover {
    background: var(--brand-hover);
    filter: brightness(1.02);
  }

  .verify-tx-btn--button:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }
</style>
