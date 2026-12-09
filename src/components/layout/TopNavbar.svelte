<script lang="ts">
  import AvatarMenu from './AvatarMenu.svelte';
  import CatchUpBell from './CatchUpBell.svelte';
  import CommandPaletteButton from './CommandPaletteButton.svelte';
  import SpaceSwitcher from './SpaceSwitcher.svelte';
  import TopBarBreadcrumb from './TopBarBreadcrumb.svelte';
  import TorStatusIndicator from './TorStatusIndicator.svelte';
</script>

<div class="top-navbar">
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

  .top-navbar-start,
  .top-navbar-end {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .top-navbar-end {
    justify-content: flex-end;
  }

  .top-navbar-center {
    justify-self: center;
  }
</style>
