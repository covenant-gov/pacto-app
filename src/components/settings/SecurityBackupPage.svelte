<script lang="ts">
  import { t } from 'svelte-i18n';
  import { Button } from '$lib/components/ui/button/index.js';
  import {
    evmAccountDisplayName,
    listEvmAccounts,
    type EvmAccountRow,
  } from '../../lib/wallet/evm-accounts';
  import { getInvokeErrorMessage } from '../../lib/utils/tauri-errors';
  import { currentUser } from '../../stores/auth-session';
  import { backupVerified, requireBackupVerified } from '../../stores/backup-verification';
  import type { PendingSensitiveExport } from '../../stores/sensitive-export';
  import { TooltipProvider } from '$lib/components/ui/tooltip/index.js';
  import backIcon from '../../icons/chevron-double-left.svg';
  import CopyableKeyPill from '../ui/CopyableKeyPill.svelte';
  import InfoTip from '../ui/InfoTip.svelte';
  import SensitiveExportModal from './SensitiveExportModal.svelte';

  let { onBack }: { onBack: () => void } = $props();

  let userNpub = $derived($currentUser?.npub?.trim() || '');
  let exportTarget = $state<PendingSensitiveExport | null>(null);
  let exportOpen = $state(false);
  let evmRows = $state<EvmAccountRow[]>([]);
  let loadError = $state('');
  let accountsLoaded = $state(false);
  let selectedKey = $state('nostr');

  const keyOptions = $derived.by(() => {
    const options: { value: string; label: string }[] = [];
    if (userNpub) {
      options.push({ value: 'nostr', label: $t('settings.securityBackup.nostrOption') });
    }
    for (const account of evmRows) {
      options.push({
        value: `evm:${account.id}`,
        label: evmAccountDisplayName(account),
      });
    }
    return options;
  });

  const selectedOption = $derived(
    keyOptions.find((option) => option.value === selectedKey) ?? null,
  );

  const selectedPublic = $derived.by(() => {
    if (!selectedOption) return '';
    if (selectedOption.value === 'nostr') return userNpub;
    const accountId = selectedOption.value.slice(4);
    return evmRows.find((row) => row.id === accountId)?.address?.trim() ?? '';
  });

  function openExport(target: PendingSensitiveExport): void {
    if (target.kind === 'seed' && !requireBackupVerified()) return;
    exportTarget = target;
    exportOpen = true;
  }

  function closeExport(): void {
    exportOpen = false;
    exportTarget = null;
  }

  function exportSelected(): void {
    if (!selectedOption) return;
    if (selectedOption.value === 'nostr') {
      openExport({ kind: 'nostr' });
      return;
    }
    const accountId = selectedOption.value.slice(4);
    if (!accountId) return;
    openExport({ kind: 'evm', accountId });
  }

  $effect(() => {
    void userNpub;
    void loadAccounts();
  });

  $effect(() => {
    if (!accountsLoaded) return;
    const options = keyOptions;
    if (options.length === 0) return;
    if (!options.some((option) => option.value === selectedKey)) {
      selectedKey = options[0].value;
    }
  });

  async function loadAccounts(): Promise<void> {
    if (!userNpub) {
      evmRows = [];
      loadError = '';
      accountsLoaded = true;
      return;
    }
    loadError = '';
    accountsLoaded = false;
    try {
      evmRows = (await listEvmAccounts()) ?? [];
    } catch (e) {
      evmRows = [];
      loadError = getInvokeErrorMessage(e);
    } finally {
      accountsLoaded = true;
    }
  }
</script>

<div class="security-page">
  <header class="security-page-header">
    <button
      type="button"
      class="security-back"
      onclick={onBack}
      aria-label={$t('settings.securityBackup.backAria')}
    >
      <img src={backIcon} alt="" class="security-back-icon" />
      <span>{$t('settings.securityBackup.back')}</span>
    </button>
    <h1>{$t('settings.securityBackupTitle')}</h1>
    <TooltipProvider>
      <InfoTip
        text={$t('settings.securityBackup.pinTip')}
        ariaLabel={$t('settings.securityBackup.pinTip')}
      />
    </TooltipProvider>
  </header>
  <div class="security-column">
    <section class="scope-card">
      <div class="scope-main">
        <p class="status-title">
          {$backupVerified
            ? $t('settings.securityBackup.seedBackedUp')
            : $t('settings.securityBackup.seedNotBackedUp')}
        </p>
        {#if $backupVerified === true && accountsLoaded && !loadError}
          <p class="scope-body">
            {$t('settings.securityBackup.coversAccounts', { values: { count: evmRows.length } })}
          </p>
        {/if}
      </div>
      {#if $backupVerified !== true}
        <div class="scope-action">
          <Button type="button" onclick={() => requireBackupVerified()}>
            {$t('settings.securityBackup.backUpNow')}
          </Button>
        </div>
      {/if}
    </section>

    <section class="scope-card">
      <div class="scope-main">
        <div class="scope-heading">
          <h2>{$t('settings.securityBackup.phraseTitle')}</h2>
          <span class="badge badge-recommended">{$t('settings.securityBackup.phraseBadge')}</span>
        </div>
        <p class="scope-body">{$t('settings.securityBackup.phraseBody')}</p>
      </div>
      <div class="scope-action">
        <Button type="button" onclick={() => openExport({ kind: 'seed' })}>
          {$t('export.action.open')}
        </Button>
      </div>
    </section>

    <section class="scope-card">
      <div class="scope-main">
        <h2>{$t('settings.securityBackup.oneKeyTitle')}</h2>
        <p class="scope-body">{$t('settings.securityBackup.oneKeyBody')}</p>
        {#if loadError}
          <p class="security-error" role="alert">{loadError}</p>
        {/if}
        {#if keyOptions.length > 0}
          <div class="key-picker">
            <select class="ui-select" bind:value={selectedKey} aria-label={$t('settings.securityBackup.oneKeyTitle')}>
              {#each keyOptions as option (option.value)}
                <option value={option.value}>{option.label}</option>
              {/each}
            </select>
            {#if selectedPublic}
              <CopyableKeyPill
                value={selectedPublic}
                ariaLabel={selectedOption?.value === 'nostr'
                  ? $t('profile.copyAccountId')
                  : $t('wallet.copyAddressToClipboard')}
              />
            {/if}
          </div>
        {/if}
      </div>
      <div class="scope-action">
        <Button type="button" onclick={exportSelected} disabled={!selectedOption}>
          {$t('export.action.key')}
        </Button>
      </div>
    </section>

    <section class="scope-card">
      <div class="scope-main">
        <div class="scope-heading">
          <h2>{$t('settings.securityBackup.everythingTitle')}</h2>
          <span class="badge badge-risk">{$t('settings.securityBackup.everythingBadge')}</span>
        </div>
        <p class="scope-body">{$t('settings.securityBackup.everythingBody')}</p>
      </div>
      <div class="scope-action">
        <Button type="button" onclick={() => openExport({ kind: 'all' })}>
          {$t('export.action.all')}
        </Button>
      </div>
    </section>
  </div>
</div>

<SensitiveExportModal
  open={exportOpen}
  target={exportTarget}
  npub={userNpub}
  onClose={closeExport}
/>

<style>
  .security-page {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .security-page-header {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 24px 24px 20px;
    min-width: 0;
    border-bottom: 1px solid var(--border-subtle);
    flex-shrink: 0;
  }

  .security-back {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 12px;
    background: var(--bg-elevated);
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    color: var(--text-secondary);
    font-size: 0.875rem;
    font-family: inherit;
    cursor: pointer;
    flex-shrink: 0;
    outline: none;
  }

  .security-back:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .security-back:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .security-back-icon {
    width: 18px;
    height: 18px;
    display: block;
    filter: var(--icon-dropdown-filter);
  }

  .security-column {
    box-sizing: border-box;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 24px;
    max-width: 720px;
    width: 100%;
    margin: 0 auto;
    padding: 24px;
  }

  .security-page-header h1,
  .scope-heading h2,
  .scope-main h2 {
    margin: 0;
    color: var(--text-primary);
  }

  .security-page-header h1 {
    font-size: 1.5rem;
    font-weight: 600;
    min-width: 0;
  }

  .scope-card {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    padding: 16px;
    border: 1px solid var(--border-subtle);
    border-radius: 12px;
    background: var(--bg-elevated);
  }

  .scope-main {
    min-width: 0;
    flex: 1;
  }

  .scope-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .scope-heading h2,
  .scope-main h2,
  .status-title {
    font-size: 1rem;
    font-weight: 600;
  }

  .status-title {
    margin: 0;
    color: var(--text-primary);
  }

  .scope-body {
    margin: 6px 0 0;
    color: var(--text-secondary);
    font-size: 0.9375rem;
    line-height: 1.45;
  }

  .badge {
    font-size: 0.75rem;
    font-weight: 600;
  }

  .badge-recommended {
    color: var(--success);
  }

  .badge-risk {
    color: var(--danger);
  }

  .key-picker {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    margin-top: 12px;
    max-width: 28rem;
  }

  .scope-action {
    flex-shrink: 0;
  }

  .security-error {
    margin: 8px 0 0;
    color: var(--danger);
    font-size: 0.875rem;
  }
</style>
