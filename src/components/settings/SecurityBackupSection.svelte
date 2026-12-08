<script lang="ts">
  import { t } from 'svelte-i18n';
  import { currentUser } from '../../stores/auth-session';
  import { backupVerified, requireBackupVerified } from '../../stores/backup-verification';
  import {
    pendingSensitiveExport,
    type PendingSensitiveExport,
  } from '../../stores/sensitive-export';
  import {
    evmAccountDisplayName,
    listEvmAccounts,
    type EvmAccountRow,
  } from '../../lib/wallet/evm-accounts';
  import { getInvokeErrorMessage } from '../../lib/utils/tauri-errors';
  import { Button } from '$lib/components/ui/button/index.js';
  import CopyableKeyPill from '../ui/CopyableKeyPill.svelte';
  import SettingsCollapsibleSection from './SettingsCollapsibleSection.svelte';
  import SettingsSubheading from './SettingsSubheading.svelte';
  import SettingsActionRow from './SettingsActionRow.svelte';
  import SensitiveExportModal from './SensitiveExportModal.svelte';

  let userNpub = $derived($currentUser?.npub || '');
  let exportTarget = $state<PendingSensitiveExport | null>(null);
  let exportOpen = $state(false);
  let evmRows = $state<EvmAccountRow[]>([]);
  let loadError = $state('');

  function openExport(target: PendingSensitiveExport): void {
    if (target.kind === 'seed' && !requireBackupVerified()) return;
    exportTarget = target;
    exportOpen = true;
  }

  function closeExport(): void {
    exportOpen = false;
    exportTarget = null;
  }

  $effect(() => {
    const pending = $pendingSensitiveExport;
    if (!pending) return;
    pendingSensitiveExport.set(null);
    openExport(pending);
  });

  $effect(() => {
    void userNpub;
    void loadAccounts();
  });

  async function loadAccounts(): Promise<void> {
    if (!userNpub) {
      evmRows = [];
      return;
    }
    loadError = '';
    try {
      evmRows = (await listEvmAccounts()) ?? [];
    } catch (e) {
      evmRows = [];
      loadError = getInvokeErrorMessage(e);
    }
  }
</script>

<SettingsCollapsibleSection
  sectionId="settings-security-backup"
  title={$t('settings.securityBackupTitle')}
>
  <div class="security-backup">
    <SettingsActionRow
      label={$backupVerified
        ? $t('settings.securityBackup.seedBackedUp')
        : $t('settings.securityBackup.seedNotBackedUp')}
    >
      {#if $backupVerified !== true}
        <Button type="button" onclick={() => requireBackupVerified()}>
          {$t('settings.securityBackup.backUpNow')}
        </Button>
      {/if}
    </SettingsActionRow>

    <SettingsActionRow label={$t('export.action.seed')}>
      <Button type="button" onclick={() => openExport({ kind: 'seed' })}>
        {$t('export.action.open')}
      </Button>
    </SettingsActionRow>

    <SettingsSubheading>{$t('export.action.key')}</SettingsSubheading>
    <ul class="security-backup-keys">
      <li class="security-backup-key">
        <div class="security-backup-key-text">
          <span class="security-backup-key-title">{$t('export.modal.section.nostrPrivateKey')}</span>
          {#if userNpub}
            <CopyableKeyPill value={userNpub} ariaLabel={$t('profile.copyAccountId')} />
          {/if}
        </div>
        <Button type="button" onclick={() => openExport({ kind: 'nostr' })}>
          {$t('export.action.open')}
        </Button>
      </li>
      {#each evmRows as account (account.id)}
        <li class="security-backup-key">
          <div class="security-backup-key-text">
            <span class="security-backup-key-title">
              {$t('export.modal.label.evmAccountKey', {
                values: { name: evmAccountDisplayName(account) },
              })}
            </span>
            {#if account.address}
              <CopyableKeyPill
                value={account.address}
                ariaLabel={$t('wallet.copyAddressToClipboard')}
              />
            {/if}
          </div>
          <Button type="button" onclick={() => openExport({ kind: 'evm', accountId: account.id })}>
            {$t('export.action.open')}
          </Button>
        </li>
      {/each}
    </ul>
    {#if loadError}
      <p class="security-backup-error" role="alert">{loadError}</p>
    {/if}

    <SettingsActionRow label={$t('export.action.all')}>
      <Button type="button" onclick={() => openExport({ kind: 'all' })}>
        {$t('export.action.open')}
      </Button>
    </SettingsActionRow>
  </div>
</SettingsCollapsibleSection>

<SensitiveExportModal
  open={exportOpen}
  target={exportTarget}
  npub={userNpub}
  onClose={closeExport}
/>

<style>
  .security-backup {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .security-backup-keys {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .security-backup-key {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    padding: 10px 12px;
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    background: var(--bg-panel);
  }

  .security-backup-key-text {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .security-backup-key-title {
    font-size: 0.9375rem;
    font-weight: 500;
    color: var(--text-primary);
  }

  .security-backup-error {
    margin: 0;
    color: var(--danger);
    font-size: 0.875rem;
  }
</style>
