<script lang="ts">
  import Inbox from '@lucide/svelte/icons/inbox';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import { t } from 'svelte-i18n';
  import { formatUnreadBadgeCount } from '../../lib/dm/dm-unread';
  import type { DmRequestSummary } from '../../lib/dm/dm-request-summary';

  let {
    summary,
    onclick,
  }: {
    summary: DmRequestSummary;
    onclick: () => void;
  } = $props();
</script>

<button
  type="button"
  class="dm-requests-entry"
  aria-label={$t('messaging.dm.navbar.openRequestsAria')}
  {onclick}
>
  <Inbox size={16} aria-hidden="true" />
  <span class="dm-requests-copy">
    <span class="dm-requests-title">{$t('messaging.dm.navbar.messageRequests')}</span>
    <span class="dm-requests-meta">
      {$t('messaging.dm.navbar.requestCounts', {
        values: {
          invites: summary.invites,
          known: summary.known,
          unknown: summary.unknown,
        },
      })}
    </span>
    <span class="dm-requests-spam">
      {$t('messaging.dm.navbar.likelySpamCollapsed', { values: { count: summary.spam } })}
    </span>
  </span>
  {#if summary.mutedBadge > 0}
    <span class="dm-requests-muted">{formatUnreadBadgeCount(summary.mutedBadge)}</span>
  {/if}
  <ChevronRight size={16} aria-hidden="true" />
</button>

<style>
  .dm-requests-entry {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    width: 100%;
    padding: 10px 12px;
    margin: 0;
    border: none;
    border-top: 1px solid var(--border-subtle);
    background: var(--bg-panel);
    color: var(--text-primary);
    font: inherit;
    text-align: left;
    cursor: pointer;
    flex-shrink: 0;
    box-sizing: border-box;
  }

  .dm-requests-entry:hover {
    background: var(--bg-hover);
  }

  .dm-requests-entry:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: -2px;
  }

  .dm-requests-copy {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .dm-requests-title {
    font-size: 0.8125rem;
    font-weight: 600;
  }

  .dm-requests-meta,
  .dm-requests-spam {
    font-size: 0.6875rem;
    color: var(--text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dm-requests-muted {
    flex-shrink: 0;
    min-width: 20px;
    height: 20px;
    padding: 0 6px;
    border-radius: 999px;
    background: var(--text-muted);
    color: var(--bg-panel);
    font-size: 0.6875rem;
    font-weight: 700;
    line-height: 20px;
    text-align: center;
  }
</style>
