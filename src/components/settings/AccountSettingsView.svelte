<script lang="ts">
  import { currentUser } from '../../stores/auth-session';
  import { activeView, accountDestination, openAccountSettings } from '../../stores/app';
  import { t } from 'svelte-i18n';
  import SettingsPage from './SettingsPage.svelte';
  import NostrSettingsSection from './NostrSettingsSection.svelte';
  import AppSettingsSection from './AppSettingsSection.svelte';
  import NotificationsSection from './NotificationsSection.svelte';
  import HiddenCommonsSection from './HiddenCommonsSection.svelte';
  import ExperimentalSection from './ExperimentalSection.svelte';
  import SecurityBackupPage from './SecurityBackupPage.svelte';
  import DangerZoneSection from './DangerZoneSection.svelte';
  import SettingsCollapsibleSection from './SettingsCollapsibleSection.svelte';
  import SettingsEvmSection from './SettingsEvmSection.svelte';

  function goBack() {
    $activeView = 'hub';
  }

  let userNpub = $derived($currentUser?.npub || '');
</script>

<div class="account-settings">
  {#if $accountDestination === 'security'}
    <SecurityBackupPage onBack={() => openAccountSettings()} />
  {:else}
    <SettingsPage onBack={goBack}>
      {#if userNpub}
        <NostrSettingsSection />

        <SettingsCollapsibleSection
          sectionId="settings-evm"
          title={$t('settings.evmSettingsTitle')}
        >
          <SettingsEvmSection />
        </SettingsCollapsibleSection>

        <AppSettingsSection />
        <NotificationsSection />
        <HiddenCommonsSection />
        <ExperimentalSection />
      {/if}

      <DangerZoneSection />
    </SettingsPage>
  {/if}
</div>

<style>
  .account-settings {
    flex: 1;
    display: flex;
    flex-direction: column;
    background: var(--bg-panel);
    height: 100%;
    min-height: 0;
    overflow: hidden;
    border-left: 1px solid var(--border-subtle);
  }
</style>
