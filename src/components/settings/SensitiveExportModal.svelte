<script lang="ts">
  import { t } from 'svelte-i18n';
  import { get } from 'svelte/store';
  import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
  import Check from '@lucide/svelte/icons/check';
  import LoaderCircle from '@lucide/svelte/icons/loader-circle';
  import { Button } from '$lib/components/ui/button/index.js';
  import {
    clearClipboard,
    exportSensitivePlaintext,
    exportSensitiveToClipboard,
    exportSensitiveToDownloads,
  } from '../../lib/api/auth';
  import { getInvokeErrorMessage } from '../../lib/utils/tauri-errors';
  import {
    evmAccountDisplayName,
    listEvmAccounts,
    type EvmAccountRow,
  } from '../../lib/wallet/evm-accounts';
  import { showToast } from '../../stores/toast';
  import { appConfig } from '../../stores/app-config';
  import type { PendingSensitiveExport } from '../../stores/sensitive-export';
  import Modal from '../ui/Modal.svelte';
  import PinInput from '../auth/PinInput.svelte';
  import InfoTip from '../ui/InfoTip.svelte';
  import CopyableKeyPill from '../ui/CopyableKeyPill.svelte';
  import { TooltipProvider } from '$lib/components/ui/tooltip/index.js';
  import { parseExportBackoffSeconds, type SensitiveExportKind } from './sensitive-export';
  import ExportModalStyles from './ExportModalStyles.svelte';

  let {
    open = false,
    target = null,
    npub = '',
    onClose = () => {},
  }: {
    open?: boolean;
    target?: PendingSensitiveExport | null;
    npub?: string;
    onClose?: () => void;
  } = $props();

  const titleId = 'sensitive-export-title';
  const descId = 'sensitive-export-desc';
  const CLEAR_BUSY_ID = '__clear__';

  type Phase = 'form' | 'copied' | 'cleared';

  interface ExportTarget {
    id: string;
    kind: SensitiveExportKind;
    accountId?: string;
    title: string;
  }

  let phase = $state<Phase>('form');
  let pin = $state('');
  let pinError = $state('');
  let busy = $state(false);
  let busyId = $state<string | null>(null);
  let formEpoch = $state(0);
  let backoffUntil = $state(0);
  let rowBackoffUntil = $state<Record<string, number>>({});
  let now = $state(Date.now());
  let rootEl: HTMLDivElement | undefined = $state();
  let evmRows = $state<EvmAccountRow[]>([]);
  let loadState = $state<'idle' | 'loading' | 'ready' | 'error'>('idle');
  let loadError = $state('');
  let copiedIds = $state<Record<string, boolean>>({});
  let rowErrors = $state<Record<string, string>>({});
  let clipboardCleared = $state(false);
  let revealedSeed = $state('');

  let wasOpen = false;
  let loadGen = 0;
  let pinDigitCount = $derived($appConfig.pinDigitCount);
  let pinReady = $derived(pin.length === pinDigitCount);
  let isAll = $derived(target?.kind === 'all');
  let singleKind = $derived.by((): SensitiveExportKind | null => {
    if (!target || target.kind === 'all') return null;
    return target.kind;
  });
  let backoffSeconds = $derived(
    backoffUntil > now ? Math.max(1, Math.ceil((backoffUntil - now) / 1000)) : 0
  );
  let anyCopied = $derived(Object.values(copiedIds).some(Boolean));

  let evmAccount = $derived.by(() => {
    if (target?.kind !== 'evm') return null;
    return evmRows.find((row) => row.id === target.accountId) ?? null;
  });

  let title = $derived(
    isAll
      ? $t('export.modal.title.all')
      : singleKind === 'nostr'
        ? $t('export.modal.title.nsec')
        : singleKind === 'seed'
          ? $t('export.modal.title.seed')
          : $t('export.modal.title.privateKey')
  );

  let warning = $derived(
    isAll
      ? $t('export.modal.warning.all')
      : singleKind === 'nostr'
        ? $t('export.modal.warning.nsec')
        : singleKind === 'seed'
          ? $t('export.modal.warning.seed')
          : $t('export.modal.warning.privateKey')
  );

  let identityLabel = $derived.by(() => {
    if (singleKind === 'nostr') return $t('export.modal.section.nostrPrivateKey');
    if (singleKind === 'seed') return $t('export.modal.label.seedPhrase');
    if (singleKind === 'evm' && evmAccount) {
      return $t('export.modal.label.evmAccountKey', {
        values: { name: evmAccountDisplayName(evmAccount) },
      });
    }
    return '';
  });

  let identityValue = $derived.by(() => {
    if (singleKind === 'nostr') return npub.trim();
    if (singleKind === 'evm') return evmAccount?.address?.trim() ?? '';
    return '';
  });

  let targets = $derived.by((): ExportTarget[] => {
    if (!isAll) return [];
    const rows: ExportTarget[] = [
      { id: 'nostr', kind: 'nostr', title: $t('export.modal.section.nostrPrivateKey') },
      { id: 'seed', kind: 'seed', title: $t('export.modal.label.seedPhrase') },
    ];
    for (const account of evmRows) {
      rows.push({
        id: `evm:${account.id}`,
        kind: 'evm',
        accountId: account.id,
        title: $t('export.modal.label.evmAccountKey', {
          values: { name: evmAccountDisplayName(account) },
        }),
      });
    }
    return rows;
  });

  function remainingSeconds(id: string): number {
    const until = rowBackoffUntil[id] ?? 0;
    if (until <= now) return 0;
    return Math.max(1, Math.ceil((until - now) / 1000));
  }

  function resetState(): void {
    phase = 'form';
    pin = '';
    pinError = '';
    busy = false;
    busyId = null;
    backoffUntil = 0;
    rowBackoffUntil = {};
    copiedIds = {};
    clipboardCleared = false;
    rowErrors = {};
    evmRows = [];
    loadState = 'idle';
    loadError = '';
    revealedSeed = '';
    formEpoch += 1;
    loadGen += 1;
  }

  function handleClose(): void {
    if (busy || busyId) return;
    revealedSeed = '';
    resetState();
    onClose();
  }

  function copyAgain(): void {
    resetState();
    if (target?.kind === 'evm' || isAll) void loadAccounts();
  }

  async function loadAccounts(): Promise<void> {
    const gen = ++loadGen;
    loadState = 'loading';
    loadError = '';
    try {
      const rows = (await listEvmAccounts()) ?? [];
      if (gen !== loadGen) return;
      evmRows = rows;
      loadState = 'ready';
    } catch (e) {
      if (gen !== loadGen) return;
      evmRows = [];
      loadState = 'error';
      loadError = getInvokeErrorMessage(e, get(t)('export.modal.error.loadAccounts'));
    }
  }

  $effect(() => {
    const isOpen = open;
    if (isOpen && !wasOpen) {
      resetState();
      if (target?.kind === 'evm' || target?.kind === 'all') void loadAccounts();
    }
    wasOpen = isOpen;
  });

  $effect(() => {
    if (!open) return;
    const pending =
      backoffUntil > Date.now() || Object.values(rowBackoffUntil).some((until) => until > Date.now());
    if (!pending) return;
    const timer = setInterval(() => {
      now = Date.now();
    }, 250);
    return () => clearInterval(timer);
  });

  $effect(() => {
    if (!open || (phase !== 'form' && !isAll)) return;
    if (singleKind === 'evm' && !evmAccount && loadState !== 'ready') return;
    const el = rootEl;
    const timer = setTimeout(() => el?.querySelector('input')?.focus(), 50);
    return () => clearTimeout(timer);
  });

  function applyBackoff(message: string, rowId?: string): boolean {
    const wait = parseExportBackoffSeconds(message);
    if (wait == null) return false;
    if (rowId) {
      rowBackoffUntil = { ...rowBackoffUntil, [rowId]: Date.now() + wait * 1000 };
    } else {
      backoffUntil = Date.now() + wait * 1000;
    }
    now = Date.now();
    return true;
  }

  async function copySecret(): Promise<void> {
    if (busy || !pinReady || backoffSeconds > 0 || !singleKind) return;
    if (singleKind === 'evm' && !evmAccount) return;
    busy = true;
    pinError = '';
    const tFn = get(t);
    try {
      await exportSensitiveToClipboard(
        singleKind,
        singleKind === 'evm' ? evmAccount!.id : undefined,
        pin
      );
      phase = 'copied';
    } catch (e) {
      const fallback =
        singleKind === 'nostr'
          ? tFn('export.error.couldNotExportNsec')
          : singleKind === 'seed'
            ? tFn('export.error.couldNotExportSeedPhrase')
            : tFn('export.error.couldNotExportPrivateKey');
      const message = getInvokeErrorMessage(e, fallback);
      if (!applyBackoff(message)) pinError = message;
      showToast(message, undefined, undefined, { error: true });
    } finally {
      busy = false;
    }
  }

  async function downloadSeed(): Promise<void> {
    if (busy || !pinReady || backoffSeconds > 0) return;
    busy = true;
    pinError = '';
    const tFn = get(t);
    try {
      const { filename } = await exportSensitiveToDownloads(pin);
      showToast(tFn('export.toast.downloaded', { values: { filename } }));
    } catch (e) {
      const message = getInvokeErrorMessage(e, tFn('export.toast.couldNotDownload'));
      if (!applyBackoff(message)) pinError = message;
      showToast(message, undefined, undefined, { error: true });
    } finally {
      busy = false;
    }
  }

  async function revealSeed(): Promise<void> {
    if (busy || !pinReady || backoffSeconds > 0) return;
    if (revealedSeed) {
      revealedSeed = '';
      return;
    }
    busy = true;
    pinError = '';
    const tFn = get(t);
    try {
      revealedSeed = await exportSensitivePlaintext(pin);
    } catch (e) {
      const message = getInvokeErrorMessage(e, tFn('export.toast.couldNotReveal'));
      if (!applyBackoff(message)) pinError = message;
      showToast(message, undefined, undefined, { error: true });
    } finally {
      busy = false;
    }
  }

  async function copyTarget(row: ExportTarget): Promise<void> {
    if (busyId || !pinReady || remainingSeconds(row.id) > 0) return;
    busyId = row.id;
    rowErrors = { ...rowErrors, [row.id]: '' };
    const tFn = get(t);
    try {
      await exportSensitiveToClipboard(row.kind, row.accountId, pin);
      copiedIds = { ...copiedIds, [row.id]: true };
      clipboardCleared = false;
    } catch (e) {
      const message = getInvokeErrorMessage(e, tFn('export.error.couldNotExportSecrets'));
      if (applyBackoff(message, row.id)) {
        /* wait */
      } else if (/incorrect pin/i.test(message)) {
        pin = '';
        pinError = message;
        formEpoch += 1;
      } else {
        rowErrors = { ...rowErrors, [row.id]: message };
      }
      showToast(message, undefined, undefined, { error: true });
    } finally {
      busyId = null;
    }
  }

  async function downloadTarget(row: ExportTarget): Promise<void> {
    if (row.kind !== 'seed' || busyId || !pinReady || remainingSeconds(row.id) > 0) return;
    busyId = `${row.id}:download`;
    rowErrors = { ...rowErrors, [row.id]: '' };
    const tFn = get(t);
    try {
      const { filename } = await exportSensitiveToDownloads(pin);
      showToast(tFn('export.toast.downloaded', { values: { filename } }));
    } catch (e) {
      const message = getInvokeErrorMessage(e, tFn('export.toast.couldNotDownload'));
      if (applyBackoff(message, row.id)) {
        /* wait */
      } else if (/incorrect pin/i.test(message)) {
        pin = '';
        pinError = message;
        formEpoch += 1;
      } else {
        rowErrors = { ...rowErrors, [row.id]: message };
      }
      showToast(message, undefined, undefined, { error: true });
    } finally {
      busyId = null;
    }
  }

  async function clearNow(): Promise<void> {
    if (busy || busyId) return;
    if (isAll) busyId = CLEAR_BUSY_ID;
    else busy = true;
    try {
      await clearClipboard();
      if (isAll) {
        copiedIds = {};
        clipboardCleared = true;
      } else {
        phase = 'cleared';
      }
    } catch (e) {
      const message = getInvokeErrorMessage(e, get(t)('export.error.couldNotClearClipboard'));
      showToast(message, undefined, undefined, { error: true });
    } finally {
      busy = false;
      busyId = null;
    }
  }
</script>

{#if open && target}
  <Modal {titleId} descriptionId={descId} onClose={handleClose} dismissible={!busy && !busyId}>
    <TooltipProvider>
      <div class="sensitive-export" bind:this={rootEl}>
        <ExportModalStyles />
        <h2 id={titleId}>{title}</h2>

        {#if singleKind === 'evm' && loadState === 'ready' && !evmAccount}
          <p id={descId} class="export-desc">{$t('export.modal.empty.noAccount')}</p>
          <div class="export-actions">
            <Button type="button" onclick={handleClose}>{$t('export.modal.action.done')}</Button>
          </div>
        {:else if !isAll && phase === 'copied'}
          <div class="export-success" role="status">
            <span class="export-success-icon" aria-hidden="true">
              <Check class="size-5" />
            </span>
            <div>
              <p class="export-success-title">{$t('export.modal.success.title')}</p>
              <p id={descId}>{$t('export.modal.success.clearedIn90')}</p>
            </div>
          </div>
          <div class="export-actions">
            <Button type="button" variant="outline" onclick={copyAgain} disabled={busy}>
              {$t('export.modal.action.copyAgain')}
            </Button>
            <Button type="button" variant="outline" onclick={() => void clearNow()} disabled={busy}>
              {#if busy}
                <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              {/if}
              {$t('export.modal.action.clearNow')}
            </Button>
            <Button type="button" onclick={handleClose} disabled={busy}>
              {$t('export.modal.action.done')}
            </Button>
          </div>
        {:else if !isAll && phase === 'cleared'}
          <div class="export-success" role="status">
            <span class="export-success-icon" aria-hidden="true">
              <Check class="size-5" />
            </span>
            <div>
              <p class="export-success-title">{$t('export.modal.cleared.title')}</p>
              <p id={descId}>{$t('export.modal.cleared.body')}</p>
            </div>
          </div>
          <div class="export-actions">
            <Button type="button" variant="outline" onclick={copyAgain}>
              {$t('export.modal.action.copyAgain')}
            </Button>
            <Button type="button" onclick={handleClose}>{$t('export.modal.action.done')}</Button>
          </div>
        {:else}
          {#if isAll}
            <p id={descId} class="export-desc">{$t('export.modal.subtitle.all')}</p>
          {:else if singleKind === 'nostr'}
            <p class="export-desc">{$t('export.modal.subtitle.nsec')}</p>
          {:else if singleKind === 'seed'}
            <p class="export-desc">{$t('export.modal.subtitle.seed')}</p>
          {/if}

          {#if !isAll && identityLabel}
            <p class="export-identity">{identityLabel}</p>
            {#if identityValue}
              <div class="export-identity-pill">
                <CopyableKeyPill value={identityValue} />
              </div>
            {/if}
          {/if}

          <p class="export-warning" role="note">
            <span class="export-warning-icon" aria-hidden="true">
              <TriangleAlert class="size-4" />
            </span>
            <span id={isAll ? undefined : descId}>{warning}</span>
          </p>
          {#if isAll}
            <div class="export-tips">
              <InfoTip
                text={$t('export.modal.warning.clipboardAll')}
                ariaLabel={$t('backup.modal.clipboardTipAria')}
              />
              <InfoTip
                text={$t('export.modal.warning.download')}
                ariaLabel={$t('export.modal.downloadTipAria')}
              />
            </div>
          {/if}

          {#if backoffSeconds > 0}
            <p class="export-backoff" role="status">
              {$t('export.modal.backoff.body', { values: { seconds: backoffSeconds } })}
            </p>
          {/if}

          {#key formEpoch}
            <PinInput
              title={$t('auth.pinEnterTitle')}
              {pinDigitCount}
              compact
              isProcessing={busy || busyId !== null}
              error={pinError || null}
              onErrorClear={() => (pinError = '')}
              onChange={(next) => (pin = next)}
              onComplete={() => {}}
            />
          {/key}

          {#if isAll}
            <h3 class="export-list-heading">{$t('export.modal.list.heading')}</h3>
            {#if loadState === 'loading'}
              <p class="export-status" role="status">
                <LoaderCircle class="inline size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                {$t('export.modal.loading.accounts')}
              </p>
            {:else if loadState === 'error'}
              <div class="export-error" role="alert">{loadError}</div>
              <Button type="button" variant="outline" onclick={() => void loadAccounts()}>
                {$t('export.modal.action.retry')}
              </Button>
            {/if}

            <ul class="export-list">
              {#each targets as row (row.id)}
                {@const wait = remainingSeconds(row.id)}
                <li class="export-row">
                  <div class="export-row-text">
                    <div class="export-row-title">{row.title}</div>
                    {#if busyId === row.id}
                      <p class="export-status" role="status">{$t('export.modal.row.copying')}</p>
                    {:else if copiedIds[row.id] && !rowErrors[row.id] && wait === 0}
                      <p class="export-status export-status-ok" role="status">{$t('export.modal.row.copied')}</p>
                    {:else if wait > 0}
                      <p class="export-status" role="status">
                        {$t('export.modal.backoff.body', { values: { seconds: wait } })}
                      </p>
                    {:else if rowErrors[row.id]}
                      <p class="export-error" role="alert">{rowErrors[row.id]}</p>
                    {/if}
                  </div>
                  <div class="export-row-actions">
                    <Button
                      type="button"
                      class="h-10 shrink-0"
                      disabled={!pinReady || busyId !== null || wait > 0}
                      aria-label={wait > 0
                        ? $t('export.modal.action.wait', { values: { seconds: wait } })
                        : $t('export.modal.action.copyNamed', { values: { name: row.title } })}
                      onclick={() => void copyTarget(row)}
                    >
                      {#if busyId === row.id}
                        <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                      {/if}
                      {#if wait > 0}
                        {$t('export.modal.action.wait', { values: { seconds: wait } })}
                      {:else}
                        {$t('export.modal.action.copy')}
                      {/if}
                    </Button>
                    {#if row.kind === 'seed'}
                      <Button
                        type="button"
                        class="h-10 shrink-0"
                        variant="outline"
                        disabled={!pinReady || busyId !== null || wait > 0}
                        aria-label={$t('export.modal.action.downloadNamed', {
                          values: { name: row.title },
                        })}
                        onclick={() => void downloadTarget(row)}
                      >
                        {#if busyId === `${row.id}:download`}
                          <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        {/if}
                        {$t('export.modal.action.download')}
                      </Button>
                    {/if}
                  </div>
                </li>
              {/each}
            </ul>

            {#if loadState === 'ready' && evmRows.length === 0}
              <p class="export-status">{$t('export.modal.empty.noEvm')}</p>
            {/if}

            {#if clipboardCleared}
              <p class="export-status export-status-ok" role="status">
                {$t('export.modal.cleared.body')}
              </p>
            {/if}

            <div class="export-actions">
              <Button type="button" variant="outline" onclick={handleClose} disabled={busyId !== null}>
                {$t('settings.cancel')}
              </Button>
              {#if anyCopied}
                <Button type="button" onclick={() => void clearNow()} disabled={busyId !== null}>
                  {#if busyId === CLEAR_BUSY_ID}
                    <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  {/if}
                  {$t('export.modal.action.clearNow')}
                </Button>
              {/if}
            </div>
          {:else}
            {#if revealedSeed}
              <p class="export-seed-reveal">{revealedSeed}</p>
            {/if}
            <form
              onsubmit={(e) => {
                e.preventDefault();
                void copySecret();
              }}
            >
              <div class="export-actions">
                <Button type="button" variant="outline" onclick={handleClose} disabled={busy}>
                  {$t('settings.cancel')}
                </Button>
                {#if singleKind === 'seed'}
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!pinReady || busy || backoffSeconds > 0}
                    onclick={() => void revealSeed()}
                  >
                    {revealedSeed ? $t('export.modal.action.hide') : $t('export.modal.action.show')}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!pinReady || busy || backoffSeconds > 0}
                    onclick={() => void downloadSeed()}
                  >
                    {$t('export.modal.action.download')}
                  </Button>
                  <InfoTip
                    text={$t('export.modal.warning.download')}
                    ariaLabel={$t('export.modal.downloadTipAria')}
                  />
                {/if}
                <Button type="submit" disabled={!pinReady || busy || backoffSeconds > 0}>
                  {#if busy}
                    <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  {/if}
                  {#if backoffSeconds > 0}
                    {$t('export.modal.action.wait', { values: { seconds: backoffSeconds } })}
                  {:else}
                    {$t('export.modal.action.copyToClipboard')}
                  {/if}
                </Button>
                <InfoTip
                  text={$t('export.modal.warning.clipboard')}
                  ariaLabel={$t('backup.modal.clipboardTipAria')}
                />
              </div>
            </form>
          {/if}
        {/if}
      </div>
    </TooltipProvider>
  </Modal>
{/if}
