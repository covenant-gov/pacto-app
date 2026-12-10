<script lang="ts">
  import Globe from '@lucide/svelte/icons/globe';
  import MessageCircle from '@lucide/svelte/icons/message-circle';
  import Users from '@lucide/svelte/icons/users';
  import { t } from 'svelte-i18n';
  import { formatUnreadBadgeCount } from '../../lib/dm/dm-unread';
  import { nextHubModeIndex } from '../../lib/ui/hub-mode-tab-keyboard';
  import { applePlatform, formatSpaceShortcut } from '../../lib/shell/shell-shortcuts';
  import { selectTopNavSpace } from '../../lib/shell/select-top-nav-space';
  import { activeTopNavTab, TOP_NAV_SPACES, type TopNavTab } from '../../stores/navigation';
  import { dmSpaceUnreadCount } from '../../stores/unread';

  const apple = applePlatform(typeof navigator === 'undefined' ? '' : navigator.platform);

  const icons: Record<TopNavTab, typeof MessageCircle> = {
    dms: MessageCircle,
    squads: Users,
    commons: Globe,
  };

  function label(tab: TopNavTab): string {
    return $t(`nav.topNavbar.tabs.${tab}`);
  }

  function shortcut(tab: TopNavTab): string {
    return formatSpaceShortcut(tab, apple);
  }

  function aria(tab: TopNavTab): string {
    const name = label(tab);
    const keys = shortcut(tab);
    if (tab === 'dms' && $dmSpaceUnreadCount > 0) {
      return $t('nav.topBar.spaceUnreadAria', {
        values: { label: name, shortcut: keys, count: formatUnreadBadgeCount($dmSpaceUnreadCount) },
      });
    }
    return $t('nav.topBar.spaceAria', { values: { label: name, shortcut: keys } });
  }

  function onTabKeydown(event: KeyboardEvent, index: number) {
    const next = nextHubModeIndex(TOP_NAV_SPACES.length, index, event.key);
    if (next == null) return;
    event.preventDefault();
    const tab = TOP_NAV_SPACES[next];
    if (!tab) return;
    selectTopNavSpace(tab);
    const buttons = (event.currentTarget as HTMLElement)
      .closest('[role="tablist"]')
      ?.querySelectorAll<HTMLElement>('[role="tab"]');
    buttons?.[next]?.focus();
  }
</script>

<div class="space-switcher" role="tablist" aria-label={$t('nav.topNavbar.mainViewAria')}>
  {#each TOP_NAV_SPACES as tab, index (tab)}
    {@const Icon = icons[tab]}
    <button
      type="button"
      role="tab"
      class="space-button"
      class:active={$activeTopNavTab === tab}
      aria-selected={$activeTopNavTab === tab}
      tabindex={$activeTopNavTab === tab ? 0 : -1}
      aria-label={aria(tab)}
      title={aria(tab)}
      onclick={() => selectTopNavSpace(tab)}
      onkeydown={(e) => onTabKeydown(e, index)}
    >
      <Icon size={18} aria-hidden="true" />
      {#if tab === 'dms' && $dmSpaceUnreadCount > 0}
        <span class="space-badge">{formatUnreadBadgeCount($dmSpaceUnreadCount)}</span>
      {/if}
    </button>
  {/each}
</div>

<style>
  .space-switcher {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  :global(html.mac-overlay-titlebar) .space-switcher {
    padding: 3px 4px;
    border-radius: 10px;
    background: var(--bg-panel);
  }

  .space-button {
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

  .space-button:hover:not(.active) {
    color: var(--text-secondary);
    background: var(--bg-hover);
  }

  .space-button:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .space-button.active {
    color: var(--text-primary);
    background: var(--brand-soft);
  }

  .space-badge {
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
