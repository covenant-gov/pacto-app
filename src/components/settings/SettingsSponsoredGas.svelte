<script lang="ts">
  import { t } from 'svelte-i18n';
  import {
    classifyPimlicoApiKey,
    clearPimlicoApiKey,
    getBundlerStatus,
    pimlicoSaveErrorCode,
    setPimlicoApiKey,
    testPimlicoApiKey,
    type BundlerKeySource,
    type BundlerStatusSource,
  } from '../../lib/api/bundler';
  import { getInvokeErrorMessage } from '../../lib/utils/tauri-errors';
  import { openExternalUrl } from '../../lib/utils/open-external';
  import { USERNAME_NETWORK } from '../../stores/username';
  import { settingsSponsoredGasFocusNonce } from '../../stores/sensitive-export';
  import { showToast } from '../../stores/toast';
  import { TooltipProvider } from '$lib/components/ui/tooltip/index.js';
  import InfoTip from '../ui/InfoTip.svelte';

  const PIMLICO_DASHBOARD_URL = 'https://dashboard.pimlico.io/';

  type Busy = 'saving' | 'testing' | 'clearing' | null;

  let source = $state<BundlerStatusSource | null>(null);
  let hasStoredKey = $state(false);
  let keySource = $state<BundlerKeySource>('none');
  let storedKeyLast4 = $state<string | null>(null);
  let loading = $state(false);
  let loadError = $state(false);
  let editing = $state(false);
  let keyDraft = $state('');
  let formError = $state('');
  let testOk = $state(false);
  let unreachable = $state(false);
  let pendingUnreachableKey = $state('');
  let savedUnchecked = $state(false);
  let busy = $state<Busy>(null);
  let keyInputEl = $state<HTMLInputElement | null>(null);
  let lastFocusNonce = $state(0);
  let pendingFocus = $state(false);

  let showForm = $derived(editing || !hasStoredKey);
  let maskedKey = $derived(
    storedKeyLast4
      ? $t('settings.sponsoredGas.maskedKey', { values: { last4: storedKeyLast4 } })
      : $t('settings.sponsoredGas.saved'),
  );

  async function refreshStatus() {
    loading = true;
    loadError = false;
    try {
      const dto = await getBundlerStatus(USERNAME_NETWORK);
      source = dto.source;
      hasStoredKey = dto.hasStoredKey;
      keySource = dto.keySource;
      storedKeyLast4 = dto.storedKeyLast4;
    } catch {
      if (source === null) loadError = true;
    } finally {
      loading = false;
    }
  }

  $effect(() => {
    let cancelled = false;
    loading = true;
    loadError = false;
    void getBundlerStatus(USERNAME_NETWORK)
      .then((dto) => {
        if (cancelled) return;
        source = dto.source;
        hasStoredKey = dto.hasStoredKey;
        keySource = dto.keySource;
        storedKeyLast4 = dto.storedKeyLast4;
      })
      .catch(() => {
        if (cancelled) return;
        loadError = true;
        source = null;
      })
      .finally(() => {
        if (!cancelled) loading = false;
      });
    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    const nonce = $settingsSponsoredGasFocusNonce;
    if (nonce <= lastFocusNonce) return;
    lastFocusNonce = nonce;
    editing = true;
    pendingFocus = true;
  });

  $effect(() => {
    if (!pendingFocus || loading || !showForm) return;
    const input = keyInputEl;
    if (!input) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!pendingFocus) return;
        document.getElementById('settings-evm-pimlico')?.scrollIntoView({ block: 'nearest' });
        input.focus();
        pendingFocus = false;
      });
    });
  });

  function onKeyInput(event: Event) {
    const next = (event.currentTarget as HTMLInputElement).value;
    if (unreachable && next.trim() !== pendingUnreachableKey) {
      unreachable = false;
      pendingUnreachableKey = '';
      formError = '';
    }
  }

  function last4(key: string): string | null {
    const chars = [...key];
    return chars.length >= 4 ? chars.slice(-4).join('') : null;
  }

  function resetFormFlags() {
    formError = '';
    testOk = false;
    unreachable = false;
    pendingUnreachableKey = '';
  }

  function openReplace() {
    editing = true;
    keyDraft = '';
    resetFormFlags();
  }

  function cancelReplace() {
    editing = false;
    keyDraft = '';
    resetFormFlags();
  }

  function saveErrorMessage(code: ReturnType<typeof pimlicoSaveErrorCode>, err: unknown): string {
    if (code === 'PIMLICO_INVALID_KEY') return $t('settings.sponsoredGas.error.invalid');
    if (code === 'PIMLICO_UNREACHABLE') return $t('settings.sponsoredGas.error.unreachable');
    if (code === 'BUNDLER_CONFIG') return $t('settings.sponsoredGas.error.locked');
    return getInvokeErrorMessage(err, $t('settings.sponsoredGas.error.failed'));
  }

  async function saveKey(opts?: { saveAnyway?: boolean }) {
    if (busy) return;
    const raw = opts?.saveAnyway ? pendingUnreachableKey || keyDraft : keyDraft;
    const classified = classifyPimlicoApiKey(raw);
    if (!classified.ok) {
      formError = $t(`settings.sponsoredGas.error.${classified.error}`);
      unreachable = false;
      testOk = false;
      return;
    }
    busy = 'saving';
    formError = '';
    testOk = false;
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
      savedUnchecked = opts?.saveAnyway === true;
      showToast($t('settings.sponsoredGas.toastSaved'));
      hasStoredKey = true;
      keySource = 'stored';
      storedKeyLast4 = last4(classified.key);
      keyDraft = '';
      editing = false;
      unreachable = false;
      pendingUnreachableKey = '';
      await refreshStatus();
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
      busy = null;
    }
  }

  async function testStoredKey() {
    if (busy) return;
    busy = 'testing';
    formError = '';
    testOk = false;
    try {
      const dto = await testPimlicoApiKey({ network: USERNAME_NETWORK });
      if (dto.result === 'ok') {
        testOk = true;
        savedUnchecked = false;
      } else if (dto.result === 'invalid_key') {
        formError = $t('settings.sponsoredGas.error.invalid');
      } else if (dto.result === 'not_configured') {
        formError = $t('settings.sponsoredGas.testNotConfigured');
      } else {
        formError = $t('settings.sponsoredGas.error.unreachable');
      }
    } catch (e) {
      formError = getInvokeErrorMessage(e, $t('settings.sponsoredGas.error.failed'));
    } finally {
      busy = null;
    }
  }

  async function clearKey() {
    if (busy) return;
    busy = 'clearing';
    formError = '';
    testOk = false;
    try {
      await clearPimlicoApiKey();
      savedUnchecked = false;
      showToast($t('settings.sponsoredGas.toastCleared'));
      hasStoredKey = false;
      storedKeyLast4 = null;
      if (keySource === 'stored') keySource = 'none';
      cancelReplace();
      await refreshStatus();
    } catch (e) {
      formError = getInvokeErrorMessage(e, $t('settings.sponsoredGas.error.failed'));
    } finally {
      busy = null;
    }
  }
</script>

<TooltipProvider>
<section
  id="settings-evm-pimlico"
  class="sponsored-gas"
  aria-labelledby="settings-evm-pimlico-heading"
>
  <div class="sponsored-gas-head">
    <h3 id="settings-evm-pimlico-heading" class="sponsored-gas-h3">
      {$t('settings.sponsoredGas.title')}
    </h3>
    <InfoTip
      text={$t('settings.sponsoredGas.tip')}
      ariaLabel={$t('settings.sponsoredGas.tipAria')}
    />
  </div>

  {#if loading && source === null && !loadError}
    <p class="sponsored-gas-muted">{$t('settings.sponsoredGas.loading')}</p>
  {:else if loadError}
    <p class="sponsored-gas-error" role="alert">{$t('settings.sponsoredGas.error.load')}</p>
  {:else}
    {#if source === 'blocked_alchemy_override'}
      <p class="sponsored-gas-status" role="status">{$t('settings.sponsoredGas.overrideBlocked')}</p>
    {/if}
    {#if keySource === 'env' && !hasStoredKey}
      <p class="sponsored-gas-status" role="status">{$t('settings.sponsoredGas.operatorKey')}</p>
    {/if}

    {#if showForm}
      <div class="ui-field">
        <label class="ui-field-label" for="settings-pimlico-key-input">
          {$t('settings.sponsoredGas.keyLabel')}
        </label>
        <input
          id="settings-pimlico-key-input"
          class="ui-input"
          type="password"
          autocomplete="off"
          spellcheck="false"
          bind:this={keyInputEl}
          bind:value={keyDraft}
          oninput={onKeyInput}
          placeholder={$t('settings.sponsoredGas.keyPlaceholder')}
          disabled={busy !== null}
        />
      </div>
      {#if formError}
        <p class="sponsored-gas-error" role="alert">{formError}</p>
      {/if}
      {#if unreachable}
        <button
          type="button"
          class="sponsored-gas-btn sponsored-gas-btn-secondary"
          disabled={busy !== null}
          onclick={() => void saveKey({ saveAnyway: true })}
        >
          {$t('settings.sponsoredGas.saveAnyway')}
        </button>
      {/if}
      <div class="sponsored-gas-actions">
        <button
          type="button"
          class="sponsored-gas-btn"
          disabled={!keyDraft.trim() || busy !== null}
          onclick={() => void saveKey()}
        >
          {busy === 'saving' ? $t('settings.sponsoredGas.saving') : $t('settings.sponsoredGas.save')}
        </button>
        {#if hasStoredKey}
          <button
            type="button"
            class="sponsored-gas-btn sponsored-gas-btn-secondary"
            disabled={busy !== null}
            onclick={cancelReplace}
          >
            {$t('settings.cancel')}
          </button>
          <button
            type="button"
            class="sponsored-gas-btn-text"
            disabled={busy !== null}
            onclick={() => void clearKey()}
          >
            {busy === 'clearing' ? $t('settings.sponsoredGas.clearing') : $t('settings.sponsoredGas.clear')}
          </button>
        {/if}
      </div>
    {:else}
      <p class="sponsored-gas-mask">{maskedKey}</p>
      {#if savedUnchecked}
        <p class="sponsored-gas-status" role="status">{$t('settings.sponsoredGas.savedUnchecked')}</p>
      {/if}
      {#if testOk}
        <p class="sponsored-gas-ok" role="status">{$t('settings.sponsoredGas.testOk')}</p>
      {/if}
      {#if formError}
        <p class="sponsored-gas-error" role="alert">{formError}</p>
      {/if}
      <div class="sponsored-gas-actions">
        <button
          type="button"
          class="sponsored-gas-btn sponsored-gas-btn-secondary"
          disabled={busy !== null}
          onclick={() => void testStoredKey()}
        >
          {busy === 'testing' ? $t('settings.sponsoredGas.testing') : $t('settings.sponsoredGas.test')}
        </button>
        <button
          type="button"
          class="sponsored-gas-btn sponsored-gas-btn-secondary"
          disabled={busy !== null}
          onclick={openReplace}
        >
          {$t('settings.sponsoredGas.replace')}
        </button>
        <button
          type="button"
          class="sponsored-gas-btn-text"
          disabled={busy !== null}
          onclick={() => void clearKey()}
        >
          {busy === 'clearing' ? $t('settings.sponsoredGas.clearing') : $t('settings.sponsoredGas.clear')}
        </button>
      </div>
    {/if}
  {/if}

  <button
    type="button"
    class="sponsored-gas-link"
    onclick={() => void openExternalUrl(PIMLICO_DASHBOARD_URL)}
  >
    {$t('settings.sponsoredGas.getKey')}
  </button>
</section>
</TooltipProvider>

<style>
  .sponsored-gas {
    margin-top: 4px;
    padding-top: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .sponsored-gas-head {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .sponsored-gas-h3 {
    margin: 0;
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .sponsored-gas-muted,
  .sponsored-gas-status,
  .sponsored-gas-ok,
  .sponsored-gas-mask {
    margin: 0;
    font-size: 0.875rem;
  }

  .sponsored-gas-muted,
  .sponsored-gas-status {
    color: var(--text-muted);
  }

  .sponsored-gas-ok {
    color: var(--success);
  }

  .sponsored-gas-mask {
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    color: var(--text-primary);
  }

  .sponsored-gas-error {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--danger);
  }

  .sponsored-gas-actions {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  .sponsored-gas-btn {
    min-height: 40px;
    padding: 8px 16px;
    border-radius: 8px;
    border: none;
    background: var(--brand);
    color: var(--on-brand);
    font-weight: 600;
    font-size: 0.875rem;
    font-family: inherit;
    cursor: pointer;
  }

  .sponsored-gas-btn:hover:not(:disabled) {
    background: var(--brand-hover);
  }

  .sponsored-gas-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .sponsored-gas-btn-secondary {
    background: var(--bg-elevated);
    color: var(--text-primary);
    border: 1px solid var(--border);
  }

  .sponsored-gas-btn-secondary:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .sponsored-gas-btn-text {
    background: none;
    border: none;
    color: var(--danger);
    font-size: 0.8125rem;
    font-family: inherit;
    cursor: pointer;
    flex-shrink: 0;
  }

  .sponsored-gas-btn-text:hover:not(:disabled) {
    text-decoration: underline;
  }

  .sponsored-gas-btn-text:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .sponsored-gas-link {
    align-self: flex-start;
    background: none;
    border: none;
    padding: 0;
    color: var(--brand);
    font-size: 0.875rem;
    font-family: inherit;
    cursor: pointer;
  }

  .sponsored-gas-link:hover {
    text-decoration: underline;
  }
</style>
