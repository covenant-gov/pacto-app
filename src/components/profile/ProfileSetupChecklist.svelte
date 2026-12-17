<script lang="ts">
  import { t } from 'svelte-i18n';
  import { getInvokeErrorMessage } from '../../lib/utils/tauri-errors';
  import { showToast } from '../../stores/toast';
  import {
    getBundlerStatus,
    type BundlerStatusDto,
  } from '../../lib/api/bundler';
  import {
    getSetupChecklistHiddenSetting,
    setSetupChecklistHiddenSetting,
  } from '../../lib/api/settings';
  import { checklistGlyph } from '../../lib/governance/squad-sponsor-crew';
  import {
    isStoredPimlicoKeyDone,
    setupChecklistAllDone,
    setupChecklistDoneCount,
    setupChecklistKeyMask,
    setupChecklistVisible,
  } from '../../lib/profile/setup-checklist';
  import {
    backupVerified,
    backupVerificationModalOpen,
    promptBackupThenContinue,
  } from '../../stores/backup-verification';
  import { activeView } from '../../stores/navigation';
  import { openSettingsSponsoredGas } from '../../stores/sensitive-export';
  import { claimedUsername, USERNAME_NETWORK } from '../../stores/username';

  let { onOpenUsername }: { onOpenUsername: () => void } = $props();

  let hidden = $state(false);
  let expanded = $state(false);
  let bundlerKnown = $state(false);
  let refreshGen = 0;
  let bundler = $state<BundlerStatusDto>({
    source: 'none',
    hasStoredKey: false,
    keySource: 'none',
    storedKeyLast4: null,
  });

  let backupDone = $derived($backupVerified === true);
  let keyDone = $derived(isStoredPimlicoKeyDone(bundler.hasStoredKey));
  let usernameDone = $derived(!!$claimedUsername);
  let allDone = $derived(setupChecklistAllDone({ backupDone, keyDone, usernameDone }));
  let doneCount = $derived(setupChecklistDoneCount({ backupDone, keyDone, usernameDone }));
  let visible = $derived(setupChecklistVisible(allDone, hidden));
  let showItems = $derived(!allDone || expanded);
  let keyMask = $derived(setupChecklistKeyMask(bundler.storedKeyLast4));

  async function refreshBundler() {
    const gen = ++refreshGen;
    try {
      const next = await getBundlerStatus(USERNAME_NETWORK);
      if (gen !== refreshGen) return;
      bundler = next;
      bundlerKnown = true;
    } catch {
      /* keep the last successful status; a failed first read stays unknown */
    }
  }

  $effect(() => {
    void $activeView;
    if ($activeView !== 'profile') return;
    void refreshBundler();
  });

  $effect(() => {
    let cancelled = false;
    void getSetupChecklistHiddenSetting().then((value) => {
      if (!cancelled) hidden = value;
    });
    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    if (!bundlerKnown || allDone || !hidden) return;
    hidden = false;
    void setSetupChecklistHiddenSetting(false);
  });

  function onBackup() {
    backupVerificationModalOpen.set(true);
  }

  function onAddKey() {
    openSettingsSponsoredGas();
  }

  function onClaimUsername() {
    promptBackupThenContinue(onOpenUsername);
  }

  async function onHide() {
    try {
      await setSetupChecklistHiddenSetting(true);
      hidden = true;
      expanded = false;
    } catch (e) {
      showToast(getInvokeErrorMessage(e), undefined, undefined, { error: true });
    }
  }
</script>

{#if visible}
  <section class="setup-checklist" aria-label={$t('profile.setupChecklist.aria')}>
    {#if allDone}
      <div class="setup-complete-row">
        <p class="setup-complete-copy">{$t('profile.setupChecklist.complete')}</p>
        <div class="setup-complete-actions">
          <button
            type="button"
            class="setup-text-btn"
            aria-expanded={expanded}
            aria-label={$t('profile.setupChecklist.showAria')}
            onclick={() => (expanded = !expanded)}
          >
            {$t('profile.setupChecklist.show')}
          </button>
          <button
            type="button"
            class="setup-text-btn"
            aria-label={$t('profile.setupChecklist.hideAria')}
            onclick={() => void onHide()}
          >
            {$t('profile.setupChecklist.hide')}
          </button>
        </div>
      </div>
    {:else}
      <div class="setup-head">
        <h2 class="setup-title">{$t('profile.setupChecklist.title')}</h2>
        <p class="setup-progress">
          {$t('profile.setupChecklist.progress', { values: { done: doneCount } })}
        </p>
      </div>
    {/if}

    {#if showItems}
      <ul class="setup-list" role="list">
        <li class="setup-li" class:done={backupDone}>
          {#if backupDone}
            <div class="setup-item">
              <span class="setup-glyph setup-glyph-ok" aria-hidden="true">{checklistGlyph('done')}</span>
              <span>{$t('profile.setupChecklist.backup')}</span>
            </div>
          {:else}
            <button type="button" class="setup-item setup-item-action" onclick={onBackup}>
              <span class="setup-glyph" aria-hidden="true">{checklistGlyph('not_started')}</span>
              <span>{$t('profile.setupChecklist.backup')}</span>
            </button>
          {/if}
        </li>
        <li class="setup-li" class:done={keyDone}>
          {#if keyDone}
            <div class="setup-item">
              <span class="setup-glyph setup-glyph-ok" aria-hidden="true">{checklistGlyph('done')}</span>
              <span>{$t('profile.setupChecklist.addKey')}</span>
              <span class="setup-item-extra">
                {keyMask.kind === 'masked'
                  ? $t('profile.setupChecklist.keyMasked', { values: { last4: keyMask.last4 } })
                  : $t('profile.setupChecklist.keySaved')}
              </span>
            </div>
          {:else}
            <button type="button" class="setup-item setup-item-action" onclick={onAddKey}>
              <span class="setup-glyph" aria-hidden="true">{checklistGlyph('not_started')}</span>
              <span>{$t('profile.setupChecklist.addKey')}</span>
            </button>
          {/if}
        </li>
        <li class="setup-li" class:done={usernameDone}>
          {#if usernameDone}
            <div class="setup-item">
              <span class="setup-glyph setup-glyph-ok" aria-hidden="true">{checklistGlyph('done')}</span>
              <span>{$t('profile.setupChecklist.claimUsername')}</span>
            </div>
          {:else}
            <button type="button" class="setup-item setup-item-action" onclick={onClaimUsername}>
              <span class="setup-glyph" aria-hidden="true">{checklistGlyph('not_started')}</span>
              <span>{$t('profile.setupChecklist.claimUsername')}</span>
            </button>
          {/if}
        </li>
      </ul>
    {/if}
  </section>
{/if}

<style>
  .setup-checklist {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 16px;
    border: 1px solid var(--border-subtle);
    border-radius: 12px;
    background: var(--bg-elevated);
  }

  .setup-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }

  .setup-title {
    margin: 0;
    font-size: 1.125rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .setup-progress,
  .setup-complete-copy {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--text-secondary);
  }

  .setup-complete-copy {
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .setup-complete-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }

  .setup-complete-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .setup-text-btn {
    min-height: 32px;
    padding: 4px 8px;
    border: none;
    background: none;
    color: var(--text-secondary);
    font: inherit;
    font-size: 0.8125rem;
    cursor: pointer;
  }

  .setup-text-btn:hover {
    color: var(--text-primary);
    text-decoration: underline;
  }

  .setup-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .setup-li {
    margin: 0;
  }

  .setup-item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 40px;
    padding: 6px 4px;
    border: none;
    background: none;
    color: var(--text-primary);
    font: inherit;
    font-size: 0.9375rem;
    text-align: left;
  }

  .setup-item-action {
    cursor: pointer;
    border-radius: 8px;
  }

  .setup-item-action:hover {
    background: var(--bg-hover);
  }

  .setup-item-action:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .setup-glyph {
    flex-shrink: 0;
    width: 1.25rem;
    text-align: center;
    color: var(--text-muted);
  }

  .setup-glyph-ok {
    color: var(--success);
  }

  .setup-item-extra {
    margin-left: auto;
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 0.8125rem;
    color: var(--text-secondary);
  }
</style>
