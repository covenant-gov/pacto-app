<script lang="ts">
  import { t } from 'svelte-i18n';
  import CatchUpView from '../catch-up/CatchUpView.svelte';
  import { bindFocusTrap } from '../../lib/shell/focus-trap';
  import { catchUpDrawerOpen, closeCatchUpDrawer } from '../../stores/catch-up';

  let panelEl: HTMLDivElement | null = $state(null);

  function onKey(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    closeCatchUpDrawer();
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
    onclick={() => closeCatchUpDrawer()}
  ></button>
  <div
    class="panel"
    role="dialog"
    aria-modal="true"
    aria-label={$t('nav.topBar.catchUpAria')}
    tabindex="-1"
    bind:this={panelEl}
    onkeydown={onKey}
  >
    <CatchUpView />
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
    width: min(420px, 100%);
    min-height: 0;
    background: var(--bg-panel);
    border-left: 1px solid var(--border-subtle);
    overscroll-behavior: contain;
  }

  .panel:focus {
    outline: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .scrim,
    .panel {
      transition: none;
    }
  }
</style>
