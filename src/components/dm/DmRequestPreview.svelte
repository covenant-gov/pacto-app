<script lang="ts">
  import { t } from 'svelte-i18n';
  import VerifiedName from '../profile/VerifiedName.svelte';
  import InfoTip from '../ui/InfoTip.svelte';
  import { requestPreviewKind } from '../../lib/dm/request-preview';
  import { startDeleteDmChat } from '../../lib/dm/delete-dm-chat';
  import { toggleDmBlock } from '../../lib/api/nostr';
  import {
    acceptDmRequests,
    activeDmId,
    blockedDmNpubs,
    dmRequestMetaByNpub,
    reportDmRequest,
    type DmMessage,
  } from '../../stores/dm';

  let {
    npub,
    messages = [],
    onSendAndAccept,
  }: {
    npub: string;
    messages?: DmMessage[];
    onSendAndAccept: (content: string) => boolean | Promise<boolean>;
  } = $props();

  let draft = $state('');
  let busy = $state(false);
  let meta = $derived($dmRequestMetaByNpub[npub]);
  let inbound = $derived(messages.filter((m) => !m.mine));
  let firstSeenLabel = $derived.by(() => {
    const secs = meta?.firstSeenAt ?? 0;
    if (!secs) return '';
    return new Date(secs * 1000).toLocaleString();
  });

  function closePane(): void {
    activeDmId.set(null);
  }

  function onWindowKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    closePane();
  }

  async function accept(): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      await acceptDmRequests([npub]);
    } finally {
      busy = false;
    }
  }

  function decline(): void {
    if (busy) return;
    startDeleteDmChat(npub);
  }

  async function block(): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      const nowBlocked = await toggleDmBlock(npub);
      if (nowBlocked) {
        blockedDmNpubs.update((s) => new Set(s).add(npub));
      }
      closePane();
    } finally {
      busy = false;
    }
  }

  async function report(): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      await reportDmRequest(npub);
      closePane();
    } finally {
      busy = false;
    }
  }

  async function sendAndAccept(): Promise<void> {
    const content = draft.trim();
    if (!content || busy) return;
    busy = true;
    try {
      const ok = await onSendAndAccept(content);
      if (!ok) return;
      draft = '';
      await acceptDmRequests([npub]);
    } finally {
      busy = false;
    }
  }
</script>

<svelte:window onkeydown={onWindowKeydown} />

<section class="request-preview" aria-label={$t('messaging.dm.requestPreview.title')}>
  <header class="preview-header">
    <h2 class="preview-name"><VerifiedName {npub} /></h2>
    <ul class="preview-signals">
      {#if meta?.verifiedUsername}
        <li>{$t('messaging.dm.requestPreview.verifiedUsername')}</li>
      {/if}
      {#if meta?.sharesSquad}
        <li>{$t('messaging.dm.requestPreview.sharedSquad')}</li>
      {/if}
      {#if firstSeenLabel}
        <li>{$t('messaging.dm.requestPreview.firstSeen', { values: { time: firstSeenLabel } })}</li>
      {/if}
    </ul>
  </header>

  <div class="preview-body">
    {#if inbound.length === 0}
      <p class="preview-empty">{$t('messaging.dm.requestPreview.empty')}</p>
    {:else}
      <ul class="preview-messages">
        {#each inbound as msg (msg.id)}
          {@const kind = requestPreviewKind(msg)}
          {#if kind === 'text'}
            <li class="preview-msg">{msg.content ?? ''}</li>
          {:else if kind === 'placeholder'}
            <li class="preview-msg placeholder">{$t('messaging.dm.requestPreview.nonTextPlaceholder')}</li>
          {/if}
        {/each}
      </ul>
    {/if}
  </div>

  <div class="preview-actions">
    <button type="button" class="btn primary" disabled={busy} onclick={() => void accept()}>
      {$t('messaging.dm.requestPreview.accept')}
    </button>
    <button type="button" class="btn" disabled={busy} onclick={decline}>
      {$t('messaging.dm.requestPreview.decline')}
    </button>
    <button type="button" class="btn" disabled={busy} onclick={() => void block()}>
      {$t('messaging.dm.requestPreview.block')}
    </button>
    <span class="report-wrap">
      <button type="button" class="btn danger" disabled={busy} onclick={() => void report()}>
        {$t('messaging.dm.requestPreview.reportSpam')}
      </button>
      <InfoTip
        text={$t('messaging.dm.requestPreview.reportSpamTip')}
        ariaLabel={$t('messaging.dm.requestPreview.reportSpamTipAria')}
      />
    </span>
  </div>

  <form
    class="send-accept"
    onsubmit={(ev) => {
      ev.preventDefault();
      void sendAndAccept();
    }}
  >
    <textarea
      class="send-input"
      rows="2"
      bind:value={draft}
      disabled={busy}
      placeholder={$t('messaging.dm.requestPreview.sendPlaceholder')}
      aria-label={$t('messaging.dm.requestPreview.sendPlaceholder')}
    ></textarea>
    <button type="submit" class="btn primary" disabled={busy || !draft.trim()}>
      {$t('messaging.dm.requestPreview.sendAndAccept')}
    </button>
  </form>
</section>

<style>
  .request-preview {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: var(--bg-primary);
  }

  .preview-header {
    padding: 16px 20px 12px;
    border-bottom: 1px solid var(--border-subtle);
    flex-shrink: 0;
  }

  .preview-name {
    margin: 0;
    font-size: 1.0625rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .preview-signals {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    font-size: 0.75rem;
    color: var(--text-muted);
  }

  .preview-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 16px 20px;
  }

  .preview-empty {
    margin: 0;
    color: var(--text-muted);
    font-size: 0.875rem;
  }

  .preview-messages {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .preview-msg {
    margin: 0;
    padding: 8px 12px;
    border-radius: 8px;
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-size: 0.9375rem;
    line-height: 1.4;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  .preview-msg.placeholder {
    color: var(--text-muted);
    font-style: italic;
  }

  .preview-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 12px 20px;
    border-top: 1px solid var(--border-subtle);
    flex-shrink: 0;
  }

  .report-wrap {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .send-accept {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 0 20px 16px;
    flex-shrink: 0;
  }

  .send-input {
    width: 100%;
    box-sizing: border-box;
    resize: vertical;
    min-height: 48px;
    padding: 8px 10px;
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    background: var(--bg-elevated);
    color: var(--text-primary);
    font: inherit;
  }

  .send-input:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 1px;
  }

  .btn {
    height: 32px;
    padding: 0 12px;
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-size: 0.8125rem;
    cursor: pointer;
  }

  .btn.primary {
    background: var(--brand);
    border-color: var(--brand);
    color: var(--on-brand);
  }

  .btn.danger {
    color: var(--danger);
  }

  .btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .btn:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 1px;
  }
</style>
