<script lang="ts">
  import { fade, fly } from 'svelte/transition';
  import { prefersReducedMotion } from 'svelte/motion';
  import X from '@lucide/svelte/icons/x';
  import { t } from 'svelte-i18n';
  import CatchUpList from '../catch-up/CatchUpList.svelte';
  import RefreshIconButton from '../ui/RefreshIconButton.svelte';
  import { bindFocusTrap } from '../../lib/shell/focus-trap';
  import { openCatchUpFullView } from '../../stores/navigation';
  import {
    catchUpDrawerOpen,
    catchUpLoading,
    closeCatchUpDrawer,
    focusCatchUpBell,
    hydrateCatchUp,
  } from '../../stores/catch-up';

  let panelEl: HTMLDivElement | null = $state(null);

  const motionMs = $derived(prefersReducedMotion.current ? 0 : 200);

  function close() {
    closeCatchUpDrawer();
    focusCatchUpBell();
  }

  function onKey(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }

  function openFull() {
    openCatchUpFullView();
  }

  $effect(() => {
    if (!$catchUpDrawerOpen || !panelEl) return;
    const release = bindFocusTrap(panelEl);
    return release;
  });
</script>

{#if $catchUpDrawerOpen}
  <button
    type="button"
    class="scrim"
    aria-label={$t('nav.topBar.drawerCloseAria')}
    transition:fade={{ duration: motionMs }}
    onclick={close}
  ></button>
  <div
    class="panel"
    id="catch-up-drawer"
    role="dialog"
    aria-modal="true"
    aria-label={$t('nav.topBar.catchUpAria')}
    tabindex="-1"
    bind:this={panelEl}
    transition:fly={{ x: 24, duration: motionMs }}
    onkeydown={onKey}
  >
    <div class="head">
      <h2 class="title">{$t('notifications.catchup.title')}</h2>
      <div class="head-actions">
        <RefreshIconButton
          spinning={$catchUpLoading}
          ariaLabel={$t('notifications.catchup.refreshAria')}
          title={$t('notifications.catchup.refreshAria')}
          onclick={() => hydrateCatchUp()}
        />
        <button type="button" class="close" aria-label={$t('nav.topBar.drawerCloseAria')} onclick={close}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
    <CatchUpList />
    <div class="foot">
      <button type="button" class="full" onclick={openFull}>
        {$t('notifications.catchup.openFullView')}
      </button>
    </div>
  </div>
{/if}

<style>
  .scrim {
    position: fixed;
    top: 44px;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 20;
    border: none;
    padding: 0;
    background: rgba(0, 0, 0, 0.45);
    cursor: pointer;
  }

  .panel {
    position: fixed;
    top: 44px;
    right: 0;
    bottom: 0;
    z-index: 21;
    display: flex;
    flex-direction: column;
    width: min(392px, 100%);
    min-height: 0;
    background: var(--bg-panel);
    border-left: 1px solid var(--border-subtle);
    overscroll-behavior: contain;
  }

  .panel:focus {
    outline: none;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 12px 12px 12px 16px;
    border-bottom: 1px solid var(--border-subtle);
  }

  .title {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
    color: var(--text-primary);
  }

  .head-actions {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .close {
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

  .close:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }

  .close:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .foot {
    flex: none;
    display: flex;
    justify-content: flex-end;
    padding: 10px 14px 12px;
    border-top: 1px solid var(--border-subtle);
  }

  .full {
    padding: 6px 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
  }

  .full:hover {
    background: var(--bg-hover);
  }

  .full:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    .scrim,
    .panel {
      transition: none;
      animation: none;
    }
  }
</style>
