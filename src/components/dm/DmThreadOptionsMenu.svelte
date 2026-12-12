<script lang="ts">
  import Pin from '@lucide/svelte/icons/pin';
  import PinOff from '@lucide/svelte/icons/pin-off';
  import { t } from 'svelte-i18n';
  import DropdownMenu from '../ui/DropdownMenu.svelte';
  import NotificationLevelMenu from '../ui/NotificationLevelMenu.svelte';
  import { profiles } from '../../stores/profiles';
  import {
    type DmMuteDuration,
    dmMutesByChatId,
    durationMatchingMute,
    toggleDmMute,
  } from '../../stores/dm-mutes';
  import { DM_PIN_CAP, pinnedList, toggleWalletSidebar } from '../../stores/dm';
  import { copyTextToClipboard } from '../../lib/utils/clipboard-copy';
  import { showToast } from '../../stores/toast';

  let {
    npub,
    open = $bindable(false),
    pinMenuVisible = false,
    isPinned = false,
    showWalletButton = false,
    chatDeleting = false,
    canDelete = false,
    onSetNickname,
    onPin,
    onUnpin,
    onViewProfile,
    onBlock,
    onDelete,
  }: {
    npub: string;
    open?: boolean;
    pinMenuVisible?: boolean;
    isPinned?: boolean;
    showWalletButton?: boolean;
    chatDeleting?: boolean;
    canDelete?: boolean;
    onSetNickname: () => void;
    onPin: () => void;
    onUnpin: () => void;
    onViewProfile: () => void;
    onBlock: () => void;
    onDelete: () => void;
  } = $props();

  let pinDisabledAtCap = $derived(pinMenuVisible && !isPinned && $pinnedList.length >= DM_PIN_CAP);
  let pinCountLabel = $derived(
    $t('messaging.dm.navbar.pinnedSynced', { values: { count: $pinnedList.length } }),
  );
  let activeMute = $derived(durationMatchingMute($dmMutesByChatId[npub]));
  let blocked = $derived($profiles[npub]?.blocked === true);

  const MUTE_OPTIONS: { value: DmMuteDuration; labelKey: string }[] = [
    { value: '1h', labelKey: 'messaging.dm.thread.mute1h' },
    { value: '8h', labelKey: 'messaging.dm.thread.mute8h' },
    { value: '1w', labelKey: 'messaging.dm.thread.mute1w' },
    { value: 'forever', labelKey: 'messaging.dm.thread.muteForever' },
  ];

  async function copyNpub(close: () => void) {
    close();
    const ok = await copyTextToClipboard(npub);
    showToast(ok ? $t('messaging.message.copied') : $t('messaging.dm.thread.copyNpubFailed'));
  }

  function openWallet(close: () => void) {
    close();
    toggleWalletSidebar();
  }

  async function chooseMute(duration: DmMuteDuration, close: () => void) {
    close();
    try {
      await toggleDmMute(npub, duration);
    } catch (e) {
      showToast(e instanceof Error ? e.message : $t('messaging.dm.thread.muteError'));
    }
  }
</script>

<DropdownMenu
  class="dm-thread-options"
  align="end"
  panelClass="ui-dropdown-panel--list dm-thread-options-panel"
  bind:open
>
  {#snippet trigger({ open: isOpen, toggle, menuId })}
    <button
      type="button"
      class="dm-thread-options-trigger"
      title={$t('messaging.dm.thread.optionsTitle')}
      aria-label={$t('messaging.dm.thread.optionsAria')}
      aria-haspopup="menu"
      aria-expanded={isOpen}
      aria-controls={isOpen ? menuId : undefined}
      onclick={toggle}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
        <circle cx="12" cy="5" r="1.75" />
        <circle cx="12" cy="12" r="1.75" />
        <circle cx="12" cy="19" r="1.75" />
      </svg>
    </button>
  {/snippet}
  {#snippet children({ close })}
    {#if pinMenuVisible}
      {#if isPinned}
        <button
          type="button"
          class="ui-dropdown-item dm-thread-options-item"
          role="menuitem"
          onclick={() => {
            close();
            onUnpin();
          }}
        >
          <PinOff size={14} aria-hidden="true" />
          <span class="dm-thread-options-label">{$t('messaging.dm.thread.unpinDm')}</span>
          <span class="dm-thread-options-meta">{pinCountLabel}</span>
        </button>
      {:else}
        <button
          type="button"
          class="ui-dropdown-item dm-thread-options-item"
          role="menuitem"
          disabled={pinDisabledAtCap}
          title={pinDisabledAtCap ? $t('messaging.dm.thread.pinAtCap') : undefined}
          onclick={() => {
            if (pinDisabledAtCap) return;
            close();
            onPin();
          }}
        >
          <Pin size={14} aria-hidden="true" />
          <span class="dm-thread-options-label">
            {pinDisabledAtCap ? $t('messaging.dm.thread.pinAtCap') : $t('messaging.dm.thread.pinDm')}
          </span>
          <span class="dm-thread-options-meta">{pinCountLabel}</span>
        </button>
      {/if}
    {/if}

    <button
      type="button"
      class="ui-dropdown-item dm-thread-options-item"
      role="menuitem"
      onclick={() => {
        close();
        onSetNickname();
      }}
    >
      {$t('messaging.dm.thread.setNickname')}
    </button>

    <button
      type="button"
      class="ui-dropdown-item dm-thread-options-item"
      role="menuitem"
      onclick={() => copyNpub(close)}
    >
      {$t('messaging.dm.thread.copyNpub')}
    </button>

    {#if showWalletButton}
      <button
        type="button"
        class="ui-dropdown-item dm-thread-options-item"
        role="menuitem"
        onclick={() => openWallet(close)}
      >
        {$t('messaging.dm.thread.openWallet')}
      </button>
    {/if}

    <button
      type="button"
      class="ui-dropdown-item dm-thread-options-item"
      role="menuitem"
      onclick={() => {
        close();
        onViewProfile();
      }}
    >
      {$t('messaging.dm.thread.viewProfile')}
    </button>

    <NotificationLevelMenu chatId={npub} onSelect={close} />

    <div class="dm-thread-mute-menu" role="group" aria-label={$t('messaging.dm.thread.muteTitle')}>
      <p class="dm-thread-mute-label">{$t('messaging.dm.thread.muteTitle')}</p>
      {#each MUTE_OPTIONS as option (option.value)}
        <button
          type="button"
          class="dm-thread-mute-item"
          class:dm-thread-mute-item-active={activeMute === option.value}
          role="menuitemradio"
          aria-checked={activeMute === option.value}
          onclick={() => chooseMute(option.value, close)}
        >
          <span>{$t(option.labelKey)}</span>
          {#if activeMute === option.value}
            <span class="dm-thread-mute-check" aria-hidden="true">&check;</span>
          {/if}
        </button>
      {/each}
    </div>

    <div class="dm-thread-options-sep" role="separator"></div>

    <button
      type="button"
      class="ui-dropdown-item dm-thread-options-item"
      role="menuitem"
      onclick={() => {
        close();
        onBlock();
      }}
    >
      {blocked ? $t('messaging.dm.thread.unblockUser') : $t('messaging.dm.thread.blockUser')}
    </button>

    {#if canDelete}
      <button
        type="button"
        class="ui-dropdown-item dm-thread-options-item dm-thread-options-danger"
        role="menuitem"
        disabled={chatDeleting}
        onclick={() => {
          if (chatDeleting) return;
          close();
          onDelete();
        }}
      >
        {$t('messaging.dm.thread.deleteChat')}
      </button>
    {/if}
  {/snippet}
</DropdownMenu>

<style>
  :global(.dm-thread-options) {
    flex-shrink: 0;
  }

  :global(.dm-thread-options-panel) {
    min-width: 220px;
    max-width: min(320px, 90vw);
    max-height: min(70vh, 480px);
    overflow-y: auto;
    z-index: 50;
  }

  .dm-thread-options-trigger {
    padding: 4px 6px;
    background: transparent;
    border: 1px solid var(--border);
    border-radius: 4px;
    cursor: pointer;
    outline: none;
    color: var(--text-muted);
    display: flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
  }

  .dm-thread-options-trigger:hover {
    color: var(--text-primary);
    border-color: var(--brand);
  }

  .dm-thread-options-trigger:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 1px;
  }

  .dm-thread-options-item {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .dm-thread-options-label {
    flex: 1;
    min-width: 0;
  }

  .dm-thread-options-meta {
    margin-left: auto;
    font-size: 0.6875rem;
    color: var(--text-muted);
    font-family: var(--font-mono, ui-monospace, monospace);
    white-space: nowrap;
  }

  .dm-thread-options-danger {
    color: var(--danger);
  }

  .dm-thread-options-danger:hover:not(:disabled) {
    background: color-mix(in srgb, var(--danger) 12%, transparent);
    color: var(--danger);
  }

  .dm-thread-options-sep {
    height: 1px;
    margin: 4px 0;
    background: var(--border-subtle);
  }

  .dm-thread-mute-menu {
    padding: 4px 0;
    border-top: 1px solid var(--border-subtle);
    margin-top: 4px;
  }

  .dm-thread-mute-label {
    margin: 4px 12px;
    font-size: 0.6875rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: var(--text-muted);
  }

  .dm-thread-mute-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 8px 12px;
    border: none;
    background: none;
    color: var(--text-secondary);
    font-size: 0.875rem;
    text-align: left;
    cursor: pointer;
  }

  .dm-thread-mute-item:hover {
    background: var(--bg-hover);
  }

  .dm-thread-mute-item-active {
    color: var(--text-primary);
  }

  .dm-thread-mute-check {
    color: var(--brand);
    font-weight: 700;
  }
</style>
