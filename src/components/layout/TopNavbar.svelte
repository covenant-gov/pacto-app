<script lang="ts">
  import AvatarMenu from './AvatarMenu.svelte';
  import CatchUpBell from './CatchUpBell.svelte';
  import CommandPaletteButton from './CommandPaletteButton.svelte';
  import SpaceSwitcher from './SpaceSwitcher.svelte';
  import TopBarBreadcrumb from './TopBarBreadcrumb.svelte';
  import TorStatusIndicator from './TorStatusIndicator.svelte';
  import { t } from 'svelte-i18n';
  import { macOverlayTitleBarActive } from '../../lib/shell/macos-overlay-titlebar';

  const TITLEBAR_NO_DRAG_SELECTOR =
    'button, a, input, textarea, select, [role="button"], [role="tab"], [contenteditable="true"]';

  function titleBarInteractiveTarget(target: EventTarget | null): boolean {
    return target instanceof HTMLElement && !!target.closest(TITLEBAR_NO_DRAG_SELECTOR);
  }

  /** Tauri: data-tauri-drag-region does not bubble; grid children cover the bar — use startDragging + app-region. */
  async function handleTitleBarMouseDown(event: MouseEvent) {
    if (!macOverlayTitleBarActive()) return;
    if (event.button !== 0) return;
    if (titleBarInteractiveTarget(event.target)) return;
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const win = getCurrentWindow();
      if (event.detail >= 2) {
        await win.toggleMaximize();
        return;
      }
      await win.startDragging();
    } catch {
      // Browser or missing capability.
    }
  }
</script>

<div
  class="top-navbar"
  role="toolbar"
  tabindex="-1"
  aria-label={$t('nav.topNavbar.mainViewsAria')}
  on:mousedown={handleTitleBarMouseDown}
>
  <div class="top-navbar-rail-gutter" aria-hidden="true"></div>
  <div class="top-navbar-start">
    <SpaceSwitcher />
    <TopBarBreadcrumb />
  </div>
  <div class="top-navbar-center">
    <CommandPaletteButton />
  </div>
  <div class="top-navbar-end">
    <TorStatusIndicator />
    <CatchUpBell />
    <AvatarMenu />
  </div>
</div>

<style>
  .top-navbar {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    gap: 8px;
    box-sizing: border-box;
    width: 100%;
    height: 44px;
    min-height: 44px;
    padding: 0 10px;
    background: var(--bg-elevated);
    border-bottom: 1px solid var(--border-subtle);
  }

  .top-navbar-rail-gutter {
    display: none;
  }

  :global(html.mac-overlay-titlebar) .top-navbar {
    grid-template-columns: var(--shell-rail-width, 72px) minmax(0, 1fr) auto minmax(0, 1fr);
    padding-left: 0;
    gap: 0 8px;
    -webkit-app-region: drag;
  }

  :global(html.mac-overlay-titlebar) .top-navbar-rail-gutter {
    display: block;
    width: var(--shell-rail-width, 72px);
    height: 100%;
  }

  :global(html.mac-overlay-titlebar .top-navbar :is(button, a, input, textarea, select, [role='button'], [role='tab'])) {
    -webkit-app-region: no-drag;
  }

  :global(html.mac-overlay-titlebar--fullscreen) .top-navbar {
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    padding-left: 10px;
  }

  :global(html.mac-overlay-titlebar--fullscreen) .top-navbar-rail-gutter {
    display: none;
  }

  .top-navbar-start,
  .top-navbar-end {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  :global(html.mac-overlay-titlebar) .top-navbar-start {
    gap: 12px;
    padding-left: 4px;
  }

  .top-navbar-end {
    justify-content: flex-end;
  }

  .top-navbar-center {
    justify-self: center;
  }
</style>
