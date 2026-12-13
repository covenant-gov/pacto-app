<script lang="ts">
  import { t } from 'svelte-i18n';
  import { pactoNftCatalog } from '../../lib/wallet/pacto-nft-catalog';
  import { getWalletNetworkDisplayName } from '../../lib/wallet/assets';
  import {
    USERNAME_NETWORK,
    claimedUsername,
    hasPendingUsernameTransfer,
    usernameState,
  } from '../../stores/username';
  import CopyableKeyPill from '../ui/CopyableKeyPill.svelte';

  const catalog = pactoNftCatalog(USERNAME_NETWORK);
  const usernameEntry = $derived(catalog.find((row) => row.kind === 'username') ?? null);
  const username = $derived($claimedUsername);
  const tokenId = $derived($usernameState.record?.tokenId?.trim() || $usernameState.cached?.tokenId?.trim() || '');
  const minted = $derived(!!username && !!tokenId && tokenId !== '0');
  const boundAddress = $derived($usernameState.record?.evmAddress?.trim() || '');
  const pending = $derived($hasPendingUsernameTransfer);

  let { onOpen }: { onOpen: () => void } = $props();
</script>

<section class="username-card-section" aria-labelledby="profile-nfts-heading">
  <h2 id="profile-nfts-heading" class="username-card-title">{$t('profile.nfts.title')}</h2>
  {#if minted && usernameEntry && username}
    <article class="username-card">
      <button type="button" class="username-card-open" onclick={onOpen} aria-label={$t('profile.nfts.openUsername')}>
        <div class="username-card-art" aria-hidden="true">{username.slice(0, 1).toUpperCase()}</div>
        <div class="username-card-body">
          <p class="username-card-kind">{$t('profile.nfts.username')}</p>
          <p class="username-card-name">{username}</p>
          <p class="username-card-meta">
            {$t('profile.nfts.tokenId', { values: { id: tokenId } })}
            · {getWalletNetworkDisplayName(usernameEntry.network)}
          </p>
        </div>
      </button>
      {#if boundAddress}
        <div class="username-card-bound">
          <span class="username-card-bound-label">{$t('profile.username.boundEvm')}</span>
          <CopyableKeyPill value={boundAddress} ariaLabel={$t('profile.nfts.copyBoundEvm')} />
        </div>
      {/if}
      {#if pending}
        <p class="username-card-pending" role="status">{$t('profile.username.pendingTransfer')}</p>
      {/if}
    </article>
  {:else}
    <button type="button" class="username-card username-card-empty" onclick={onOpen}>
      <div class="username-card-art username-card-art-empty" aria-hidden="true"></div>
      <div class="username-card-body">
        <p class="username-card-name">{$t('profile.nfts.claimTitle')}</p>
        <p class="username-card-meta">{$t('profile.nfts.claimBody')}</p>
      </div>
    </button>
  {/if}
</section>

<style>
  .username-card-section {
    min-width: 0;
  }

  .username-card-title {
    margin: 0 0 12px;
    font-size: 1.125rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .username-card {
    width: 100%;
    border: 1px solid var(--border-subtle);
    border-radius: 12px;
    background: var(--bg-elevated);
    overflow: hidden;
    padding: 0;
    text-align: left;
    color: inherit;
    font: inherit;
  }

  button.username-card {
    cursor: pointer;
  }

  .username-card-open {
    display: flex;
    width: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .username-card-art {
    width: 88px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--brand);
    color: var(--on-brand);
    font-size: 2rem;
    font-weight: 700;
  }

  .username-card-art-empty {
    background: var(--bg-hover);
    min-height: 72px;
  }

  .username-card-body,
  .username-card-bound,
  .username-card-pending {
    padding-left: 14px;
    padding-right: 14px;
  }

  .username-card-body {
    padding-top: 12px;
    padding-bottom: 14px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .username-card-bound {
    padding-bottom: 8px;
  }

  .username-card-pending {
    padding-bottom: 14px;
  }

  .username-card-kind,
  .username-card-meta {
    margin: 0;
    font-size: 0.75rem;
    color: var(--text-muted);
  }

  .username-card-name {
    margin: 0;
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .username-card-bound {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    margin: 2px 0 0;
  }

  .username-card-bound-label {
    font-size: 0.75rem;
    color: var(--text-muted);
  }

  .username-card-pending {
    margin: 0;
    font-size: 0.75rem;
    font-weight: 500;
    color: var(--warning);
  }

  .username-card-open:focus-visible,
  button.username-card:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }
</style>
