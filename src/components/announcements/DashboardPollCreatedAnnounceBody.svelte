<svelte:options runes={true} />

<script lang="ts">
  import { t } from 'svelte-i18n';
  import type { DashboardPollCreatedPayload } from '../../lib/announcements';
  import { formatMessageTimestamp } from '../../lib/utils/message-formatting';

  let {
    payload,
    authorName,
    timestamp,
  }: {
    payload: DashboardPollCreatedPayload;
    authorName: string;
    timestamp: string;
  } = $props();

  const methodLabel = $derived(
    payload.vote_method === 'multi'
      ? $t('announcements.pollCreated.methodMulti')
      : payload.vote_method === 'ranked'
        ? $t('announcements.pollCreated.methodRanked')
        : payload.vote_method === 'single'
          ? $t('announcements.pollCreated.methodSingle')
          : ''
  );
</script>

<div class="poll-announce-body">
  <p class="poll-announce-badge">
    {$t('announcements.pollCreated.badge')}
    {#if methodLabel}<span class="poll-announce-method">{methodLabel}</span>{/if}
  </p>
  <h3 class="poll-announce-title">{payload.title}</h3>
  <p class="poll-announce-meta">
    {#if authorName}{authorName}{/if}
    {#if timestamp} — {formatMessageTimestamp(timestamp)}{/if}
  </p>
</div>

<style>
  .poll-announce-body {
    flex: 1;
    min-width: 0;
  }

  .poll-announce-badge {
    margin: 0 0 6px 0;
    font-size: 0.6875rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--brand);
  }

  .poll-announce-method {
    margin-left: 8px;
    color: var(--text-muted);
  }

  .poll-announce-title {
    margin: 0 0 8px 0;
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--text-primary);
    line-height: 1.35;
  }

  .poll-announce-meta {
    margin: 0;
    font-size: 0.75rem;
    color: var(--text-muted);
  }
</style>
