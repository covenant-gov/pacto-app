<script lang="ts">
  import Bell from '@lucide/svelte/icons/bell';
  import { t } from 'svelte-i18n';
  import { formatUnreadBadgeCount } from '../../lib/dm/dm-unread';
  import {
    catchUpBellButton,
    catchUpCount,
    catchUpDrawerOpen,
    toggleCatchUpDrawer,
  } from '../../stores/catch-up';

  let buttonEl = $state<HTMLButtonElement | null>(null);

  $effect(() => {
    const el = buttonEl;
    catchUpBellButton.set(el);
    return () => {
      catchUpBellButton.update((current) => (current === el ? null : current));
    };
  });

  const label = $derived(
    $catchUpCount > 0
      ? $t('nav.topBar.catchUpCountAria', {
          values: { count: formatUnreadBadgeCount($catchUpCount) },
        })
      : $t('nav.topBar.catchUpAria'),
  );
</script>

<button
  type="button"
  class="bell"
  class:open={$catchUpDrawerOpen}
  aria-label={label}
  title={$t('nav.topNavbar.tabs.catchup')}
  aria-expanded={$catchUpDrawerOpen}
  aria-controls="catch-up-drawer"
  bind:this={buttonEl}
  onclick={() => toggleCatchUpDrawer()}
>
  <Bell size={18} aria-hidden="true" />
  {#if $catchUpCount > 0}
    <span class="bell-badge">{formatUnreadBadgeCount($catchUpCount)}</span>
  {/if}
</button>

<style>
  .bell {
    position: relative;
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

  .bell:hover,
  .bell.open {
    color: var(--text-primary);
    background: var(--bg-hover);
  }

  .bell:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .bell-badge {
    position: absolute;
    top: 1px;
    right: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    border-radius: 8px;
    background: var(--brand);
    color: var(--on-brand);
    font-size: 0.625rem;
    font-weight: 600;
    line-height: 1;
  }
</style>
