<script lang="ts">
  import { t } from 'svelte-i18n';
  import {
    classifyPimlicoApiKey,
    getBundlerStatus,
    pimlicoSaveErrorCode,
    setPimlicoApiKey,
  } from '../../lib/api/bundler';
  import { getInvokeErrorMessage } from '../../lib/utils/tauri-errors';
  import { openExternalUrl } from '../../lib/utils/open-external';
  import { USERNAME_NETWORK } from '../../stores/username';
  import { openSettingsSponsoredGas } from '../../stores/sensitive-export';
  import Modal from '../ui/Modal.svelte';

  const PIMLICO_DASHBOARD_URL = 'https://dashboard.pimlico.io/';

  type Phase = 'key' | 'confirm';

  let {
    open,
    name = '',
    onClose,
    onContinue,
  }: {
    open: boolean;
    name?: string;
    onClose: () => void;
    onContinue: () => void;
  } = $props();

  let phase = $state<Phase>('key');
  let keyDraft = $state('');
  let formError = $state('');
  let unreachable = $state(false);
  let pendingUnreachableKey = $state('');
  let saving = $state(false);
  let overrideBlocked = $state(false);

  const titleId = 'pimlico-action-gate-title';
  const descId = 'pimlico-action-gate-desc';
  const mintName = $derived(name.trim());

  $effect(() => {
    if (!open) return;
    phase = 'key';
    keyDraft = '';
    formError = '';
    unreachable = false;
    pendingUnreachableKey = '';
    saving = false;
    overrideBlocked = false;
    let cancelled = false;
    void getBundlerStatus(USERNAME_NETWORK)
      .then((dto) => {
        if (cancelled) return;
        overrideBlocked = dto.source === 'blocked_alchemy_override';
      })
      .catch(() => {
        /* status copy is optional */
      });
    return () => {
      cancelled = true;
    };
  });

  function onKeyInput(event: Event) {
    const next = (event.currentTarget as HTMLInputElement).value;
    if (unreachable && next.trim() !== pendingUnreachableKey) {
      unreachable = false;
      pendingUnreachableKey = '';
      formError = '';
    }
  }

  function saveErrorMessage(code: ReturnType<typeof pimlicoSaveErrorCode>, err: unknown): string {
    if (code === 'PIMLICO_INVALID_KEY') return $t('settings.sponsoredGas.error.invalid');
    if (code === 'PIMLICO_UNREACHABLE') return $t('settings.sponsoredGas.error.unreachable');
    if (code === 'BUNDLER_CONFIG') return $t('settings.sponsoredGas.error.locked');
    return getInvokeErrorMessage(err, $t('settings.sponsoredGas.error.failed'));
  }

  async function saveKey(opts?: { saveAnyway?: boolean }) {
    if (saving) return;
    const raw = opts?.saveAnyway ? pendingUnreachableKey || keyDraft : keyDraft;
    const classified = classifyPimlicoApiKey(raw);
    if (!classified.ok) {
      formError = $t(`settings.sponsoredGas.error.${classified.error}`);
      unreachable = false;
      return;
    }
    saving = true;
    formError = '';
    if (!opts?.saveAnyway) {
      unreachable = false;
      pendingUnreachableKey = '';
    }
    try {
      if (opts?.saveAnyway) {
        await setPimlicoApiKey(classified.key, { saveAnyway: true });
      } else {
        await setPimlicoApiKey(classified.key);
      }
      unreachable = false;
      pendingUnreachableKey = '';
      keyDraft = '';
      phase = 'confirm';
    } catch (e) {
      const code = pimlicoSaveErrorCode(e);
      formError = saveErrorMessage(code, e);
      if (code === 'PIMLICO_UNREACHABLE') {
        unreachable = true;
        pendingUnreachableKey = classified.key;
      } else {
        unreachable = false;
        pendingUnreachableKey = '';
      }
    } finally {
      saving = false;
    }
  }

  function handleClose() {
    if (saving) return;
    onClose();
  }

  function handleOpenSettings() {
    if (saving) return;
    openSettingsSponsoredGas();
    onClose();
  }

  function handleContinue() {
    onContinue();
    onClose();
  }
</script>

{#if open}
  <Modal {titleId} descriptionId={descId} onClose={handleClose} dismissible={!saving}>
    {#if phase === 'confirm'}
      <h2 id={titleId}>{$t('profile.pimlicoGate.title')}</h2>
      <p id={descId} class="gate-confirm">
        {mintName
          ? $t('profile.pimlicoGate.continueMint', { values: { name: mintName } })
          : $t('profile.pimlicoGate.continueAction')}
      </p>
      <div class="gate-actions">
        <button type="button" class="btn-primary" onclick={handleContinue}>
          {$t('profile.pimlicoGate.continue')}
        </button>
        <button type="button" class="btn-secondary" onclick={handleClose}>
          {$t('profile.cancel')}
        </button>
      </div>
    {:else}
      <h2 id={titleId}>{$t('profile.pimlicoGate.title')}</h2>
      {#if overrideBlocked}
        <p id={descId} class="gate-status" role="status">
          {$t('settings.sponsoredGas.overrideBlocked')}
        </p>
      {:else}
        <p id={descId} class="visually-hidden">{$t('settings.sponsoredGas.keyLabel')}</p>
      {/if}
      <div class="ui-field">
        <label class="ui-field-label" for="pimlico-gate-key-input">
          {$t('settings.sponsoredGas.keyLabel')}
        </label>
        <input
          id="pimlico-gate-key-input"
          class="ui-input"
          type="password"
          autocomplete="off"
          spellcheck="false"
          bind:value={keyDraft}
          oninput={onKeyInput}
          placeholder={$t('settings.sponsoredGas.keyPlaceholder')}
          disabled={saving}
        />
      </div>
      {#if formError}
        <p class="gate-error" role="alert">{formError}</p>
      {/if}
      {#if unreachable}
        <button
          type="button"
          class="btn-secondary"
          disabled={saving}
          onclick={() => void saveKey({ saveAnyway: true })}
        >
          {$t('settings.sponsoredGas.saveAnyway')}
        </button>
      {/if}
      <div class="gate-actions">
        <button
          type="button"
          class="btn-primary"
          disabled={!keyDraft.trim() || saving}
          onclick={() => void saveKey()}
        >
          {saving ? $t('settings.sponsoredGas.saving') : $t('settings.sponsoredGas.save')}
        </button>
        <button type="button" class="btn-secondary" disabled={saving} onclick={handleOpenSettings}>
          {$t('profile.pimlicoGate.openSettings')}
        </button>
        <button type="button" class="btn-secondary" disabled={saving} onclick={handleClose}>
          {$t('profile.cancel')}
        </button>
      </div>
      <button
        type="button"
        class="gate-link"
        disabled={saving}
        onclick={() => void openExternalUrl(PIMLICO_DASHBOARD_URL)}
      >
        {$t('settings.sponsoredGas.getKey')}
      </button>
    {/if}
  </Modal>
{/if}

<style>
  .gate-confirm,
  .gate-status {
    margin: 0 0 16px;
    font-size: 0.875rem;
    color: var(--text-secondary);
    line-height: 1.45;
  }

  .gate-error {
    margin: 0 0 12px;
    font-size: 0.8125rem;
    color: var(--danger);
  }

  .gate-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 12px;
  }

  .gate-link {
    margin-top: 12px;
    background: none;
    border: none;
    padding: 0;
    color: var(--brand);
    font-size: 0.875rem;
    font-family: inherit;
    cursor: pointer;
  }

  .gate-link:hover:not(:disabled) {
    text-decoration: underline;
  }

  .gate-link:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
</style>
