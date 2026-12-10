<script lang="ts">
  import { t } from 'svelte-i18n';
  import Reply from '@lucide/svelte/icons/reply';
  import Copy from '@lucide/svelte/icons/copy';
  import Pencil from '@lucide/svelte/icons/pencil';
  import BookmarkPlus from '@lucide/svelte/icons/bookmark-plus';
  import Smile from '@lucide/svelte/icons/smile';

  let {
    quickReactions,
    reacted = new Set<string>(),
    canEdit = false,
    canSaveToDocs = false,
    onQuickReact,
    onMoreReactions,
    onReply,
    onCopy,
    onEdit,
    onSaveToDocs,
    onMore,
  }: {
    quickReactions: readonly string[];
    reacted?: Set<string>;
    canEdit?: boolean;
    canSaveToDocs?: boolean;
    onQuickReact: (emoji: string) => void;
    onMoreReactions: (anchor: HTMLElement) => void;
    onReply: () => void;
    onCopy: () => void;
    onEdit: () => void;
    onSaveToDocs: () => void;
    onMore: (anchor: HTMLElement) => void;
  } = $props();
</script>

<div
  class="message-hover-actions"
  role="toolbar"
  aria-label={$t('messaging.message.hoverActionsAria')}
  onpointerdown={(e) => e.stopPropagation()}
>
  <div class="message-hover-react" role="group" aria-label={$t('messaging.message.quickReactionsAria')}>
    {#each quickReactions as emoji (emoji)}
      <button
        type="button"
        class="message-hover-btn"
        class:own={reacted.has(emoji)}
        aria-pressed={reacted.has(emoji)}
        aria-label={$t('messaging.message.reactWithAria', { values: { emoji } })}
        title={$t('messaging.message.reactWithAria', { values: { emoji } })}
        onclick={() => onQuickReact(emoji)}
      >
        {emoji}
      </button>
    {/each}
    <button
      type="button"
      class="message-hover-btn"
      aria-label={$t('messaging.message.moreReactionsAria')}
      title={$t('messaging.message.moreReactionsAria')}
      onclick={(e) => onMoreReactions(e.currentTarget as HTMLElement)}
    >
      <Smile size={16} aria-hidden="true" />
    </button>
  </div>
  <button
    type="button"
    class="message-hover-btn"
    aria-label={$t('messaging.message.reply')}
    title={$t('messaging.message.reply')}
    onclick={onReply}
  >
    <Reply size={16} aria-hidden="true" />
  </button>
  <button
    type="button"
    class="message-hover-btn"
    aria-label={$t('messaging.message.copy')}
    title={$t('messaging.message.copy')}
    onclick={onCopy}
  >
    <Copy size={16} aria-hidden="true" />
  </button>
  {#if canSaveToDocs}
    <button
      type="button"
      class="message-hover-btn"
      aria-label={$t('messaging.message.saveToDocs')}
      title={$t('messaging.message.saveToDocs')}
      onclick={onSaveToDocs}
    >
      <BookmarkPlus size={16} aria-hidden="true" />
    </button>
  {/if}
  {#if canEdit}
    <button
      type="button"
      class="message-hover-btn"
      aria-label={$t('messaging.message.edit')}
      title={$t('messaging.message.edit')}
      onclick={onEdit}
    >
      <Pencil size={16} aria-hidden="true" />
    </button>
  {/if}
  <button
    type="button"
    class="message-hover-btn"
    aria-label={$t('messaging.message.hoverMoreAria')}
    title={$t('messaging.message.optionsAria')}
    onclick={(e) => onMore(e.currentTarget as HTMLElement)}
  >
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <circle cx="5" cy="12" r="1.75" />
      <circle cx="12" cy="12" r="1.75" />
      <circle cx="19" cy="12" r="1.75" />
    </svg>
  </button>
</div>

<style>
  .message-hover-actions {
    display: flex;
    align-items: center;
    gap: 2px;
    max-width: min(100%, 360px);
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-elevated);
    box-shadow: 0 4px 16px color-mix(in srgb, var(--text-primary) 16%, transparent);
    overflow-x: auto;
  }

  .message-hover-react {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .message-hover-btn {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.75rem;
    height: 1.75rem;
    padding: 0;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--text-secondary);
    font-size: 0.875rem;
    cursor: pointer;
  }

  .message-hover-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .message-hover-btn.own {
    background: color-mix(in srgb, var(--brand) 16%, transparent);
  }

  .message-hover-btn:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 1px;
  }
</style>
