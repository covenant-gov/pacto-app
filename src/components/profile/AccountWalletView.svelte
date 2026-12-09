<script lang="ts">
  import { t } from 'svelte-i18n';
  import { currentUser } from '../../stores/auth-session';
  import type { EvmAccountRow } from '../../lib/wallet/evm-accounts';
  import EvmDashGasSection from '../settings/EvmDashGasSection.svelte';
  import ProfileEvmAccounts from './ProfileEvmAccounts.svelte';
  import ProfileWalletHero from './ProfileWalletHero.svelte';

  let userNpub = $derived($currentUser?.npub || '');
  let evmAccountList: EvmAccountRow[] = $state([]);
</script>

<div class="account-wallet">
  <header class="account-wallet-header">
    <h1 class="account-wallet-title">{$t('wallet.walletTitle')}</h1>
  </header>
  {#if userNpub}
    <div class="account-wallet-main">
      <ProfileWalletHero accountNpub={userNpub} {evmAccountList} />
      <ProfileEvmAccounts bind:evmAccountList />
      <EvmDashGasSection />
    </div>
  {/if}
</div>

<style>
  .account-wallet {
    flex: 1;
    display: flex;
    flex-direction: column;
    background: var(--bg-panel);
    height: 100%;
    min-height: 0;
    overflow: hidden;
    border-left: 1px solid var(--border-subtle);
  }

  .account-wallet-header {
    display: flex;
    align-items: center;
    padding: 24px 32px 20px;
    min-width: 0;
    border-bottom: 1px solid var(--border-subtle);
    flex-shrink: 0;
  }

  .account-wallet-title {
    margin: 0;
    font-size: 1.5rem;
    font-weight: 600;
    color: var(--text-primary);
    min-width: 0;
  }

  .account-wallet-main {
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 32px;
    width: min(720px, 100%);
    padding: 24px 32px 64px;
    box-sizing: border-box;
  }
</style>
