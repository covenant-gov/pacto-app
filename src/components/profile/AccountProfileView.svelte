<script lang="ts">
  import { Shield } from '@lucide/svelte';
  import { t } from 'svelte-i18n';
  import { currentUser } from '../../stores/auth-session';
  import { consumeProfileUsernameFocus, profileUsernameFocusNonce } from '../../stores/navigation';
  import { openSecurityBackupSection } from '../../stores/sensitive-export';
  import ProfileSection from '../settings/ProfileSection.svelte';
  import ProfileSetupChecklist from './ProfileSetupChecklist.svelte';
  import ProfileUsernameCard from './ProfileUsernameCard.svelte';
  import ProfileWalletCard from './ProfileWalletCard.svelte';
  import UsernameNftView from './UsernameNftView.svelte';

  let userNpub = $derived($currentUser?.npub || '');
  let usernameNftOpen = $state(false);

  $effect(() => {
    void $profileUsernameFocusNonce;
    if (!consumeProfileUsernameFocus()) return;
    usernameNftOpen = true;
  });
</script>

<div class="account-profile">
  <div class="account-profile-main">
    {#if usernameNftOpen}
      <UsernameNftView onBack={() => (usernameNftOpen = false)} />
    {:else}
      <div class="account-profile-stack">
        <ProfileSetupChecklist onOpenUsername={() => (usernameNftOpen = true)} />
        <ProfileSection />
        <ProfileUsernameCard onOpen={() => (usernameNftOpen = true)} />
        {#if userNpub}
          <ProfileWalletCard accountNpub={userNpub} />
        {/if}
        <button type="button" class="security-link" onclick={() => openSecurityBackupSection()}>
          <span class="security-icon" aria-hidden="true"><Shield size={18} /></span>
          <span class="security-copy">
            <span class="security-title">{$t('nav.settings.sections.securityBackup')}</span>
            <span class="security-body">{$t('profile.securityLinkBody')}</span>
          </span>
        </button>
      </div>
    {/if}
  </div>
</div>

<style>
  .account-profile {
    flex: 1;
    display: flex;
    flex-direction: column;
    background: var(--bg-panel);
    height: 100%;
    min-height: 0;
    overflow: hidden;
    border-left: 1px solid var(--border-subtle);
  }

  .account-profile-main {
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    padding: 24px 32px 64px;
    box-sizing: border-box;
  }

  .account-profile-stack {
    display: flex;
    flex-direction: column;
    gap: 24px;
    width: min(720px, 100%);
    min-width: 0;
  }

  .security-link {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 44px;
    padding: 12px 14px;
    border: 1px solid var(--border-subtle);
    border-radius: 12px;
    background: var(--bg-elevated);
    color: var(--text-primary);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .security-link:hover {
    background: var(--bg-hover);
  }

  .security-link:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .security-icon {
    display: inline-flex;
    flex-shrink: 0;
    color: var(--text-secondary);
  }

  .security-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .security-title {
    font-size: 0.9375rem;
    font-weight: 600;
  }

  .security-body {
    font-size: 0.8125rem;
    color: var(--text-secondary);
  }
</style>
