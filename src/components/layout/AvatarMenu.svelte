<script lang="ts">
  import { t } from 'svelte-i18n';
  import { lockAppSession } from '../../lib/app/lock-app-session';
  import { cycleTheme } from '../../lib/shell/cycle-theme';
  import { bindFocusTrap } from '../../lib/shell/focus-trap';
  import { applePlatform, formatLockShortcut } from '../../lib/shell/shell-shortcuts';
  import {
    openAccountProfile,
    openAccountSettings,
    openAccountWallet,
  } from '../../stores/navigation';
  import { openSecurityBackupSection } from '../../stores/sensitive-export';
  import { theme, THEME_OPTIONS } from '../../stores/theme';

  const lockShortcut = formatLockShortcut(
    applePlatform(typeof navigator === 'undefined' ? '' : navigator.platform),
  );

  let open = $state(false);
  let rootEl: HTMLDivElement | null = $state(null);
  let panelEl: HTMLDivElement | null = $state(null);

  const themeLabelKey = $derived(
    THEME_OPTIONS.find((option) => option.value === $theme)?.labelKey ?? THEME_OPTIONS[0].labelKey,
  );

  function close() {
    open = false;
  }

  function toggle() {
    open = !open;
  }

  function onMenuKey(event: KeyboardEvent) {
    if (!panelEl) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    const items = Array.from(panelEl.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    if (items.length === 0) return;
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  }

  $effect(() => {
    if (!open) return;
    const panel = panelEl;
    if (!panel) return;
    const release = bindFocusTrap(panel);
    function onPointer(event: PointerEvent) {
      if (rootEl && event.target instanceof Node && rootEl.contains(event.target)) return;
      open = false;
    }
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      release();
    };
  });
</script>

<div class="avatar" bind:this={rootEl}>
  <button
    type="button"
    class="avatar-button"
    class:open
    aria-label={$t('nav.topBar.avatarMenuAria')}
    aria-haspopup="menu"
    aria-expanded={open}
    onclick={toggle}
  >
    <svg class="avatar-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5.3163 19.4384C5.92462 18.0052 7.34492 17 9 17H15C16.6551 17 18.0754 18.0052 18.6837 19.4384M16 9.5C16 11.7091 14.2091 13.5 12 13.5C9.79086 13.5 8 11.7091 8 9.5C8 7.29086 9.79086 5.5 12 5.5C14.2091 5.5 16 7.29086 16 9.5ZM22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C17.5228 2 22 6.47715 22 12Z"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  </button>
  {#if open}
    <div
      class="menu"
      role="menu"
      tabindex="-1"
      bind:this={panelEl}
      aria-label={$t('nav.topBar.avatarMenuAria')}
      onkeydown={onMenuKey}
    >
      <button type="button" class="menu-item" role="menuitem" onclick={() => { openAccountProfile(); close(); }}>
        {$t('nav.navbar.profile')}
      </button>
      <button type="button" class="menu-item" role="menuitem" onclick={() => { openAccountWallet(); close(); }}>
        {$t('wallet.walletTitle')}
      </button>
      <button
        type="button"
        class="menu-item"
        role="menuitem"
        onclick={() => { openSecurityBackupSection(); close(); }}
      >
        {$t('nav.settings.sections.securityBackup')}
      </button>
      <button type="button" class="menu-item" role="menuitem" onclick={() => { openAccountSettings(); close(); }}>
        {$t('nav.navbar.settings')}
      </button>
      <button type="button" class="menu-item" role="menuitem" onclick={() => cycleTheme()}>
        <span>{$t('settings.appearanceTitle')}</span>
        <span class="menu-aside">{$t(themeLabelKey)}</span>
      </button>
      <button
        type="button"
        class="menu-item"
        role="menuitem"
        aria-label={$t('nav.topBar.lockAria', { values: { shortcut: lockShortcut } })}
        onclick={() => { close(); void lockAppSession(); }}
      >
        <span>{$t('nav.navbar.lock')}</span>
        <span class="menu-aside">{lockShortcut}</span>
      </button>
    </div>
  {/if}
</div>

<style>
  .avatar {
    position: relative;
    flex-shrink: 0;
  }

  .avatar-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }

  .avatar-button:hover,
  .avatar-button.open {
    color: var(--text-primary);
    background: var(--bg-hover);
  }

  .avatar-button:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .avatar-icon {
    width: 18px;
    height: 18px;
  }

  .menu {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 40;
    display: flex;
    flex-direction: column;
    min-width: 220px;
    padding: 4px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--bg-elevated);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
  }

  .menu:focus {
    outline: none;
  }

  .menu-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    padding: 8px 10px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--text-primary);
    font: inherit;
    font-size: 0.875rem;
    text-align: left;
    cursor: pointer;
  }

  .menu-item:hover,
  .menu-item:focus-visible {
    background: var(--bg-hover);
    outline: none;
  }

  .menu-aside {
    color: var(--text-muted);
    font-size: 0.75rem;
    flex-shrink: 0;
  }
</style>
