<script lang="ts">
  import type { Snippet } from 'svelte';
  import { tick } from 'svelte';

  let {
    trigger,
    children,
    align = 'start',
    panelRole = 'menu',
    panelClass = '',
    multiselectable = false,
    disabled = false,
    class: className = '',
    open = $bindable(false),
  }: {
    trigger: Snippet<[{ open: boolean; toggle: () => void; menuId: string }]>;
    children: Snippet<[{ close: () => void }]>;
    align?: 'start' | 'end' | 'stretch';
    panelRole?: 'menu' | 'listbox';
    panelClass?: string;
    multiselectable?: boolean;
    disabled?: boolean;
    class?: string;
    open?: boolean;
  } = $props();

  const menuId = $props.id();
  let rootEl: HTMLDivElement | null = $state(null);
  let panelEl: HTMLDivElement | null = $state(null);
  let triggerEl: HTMLElement | null = null;

  function toggle() {
    if (disabled) return;
    open = !open;
  }

  function close() {
    open = false;
  }

  function menuItems(): HTMLElement[] {
    if (!panelEl) return [];
    return Array.from(
      panelEl.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]'),
    ).filter((el) => {
      if (el.getAttribute('aria-disabled') === 'true') return false;
      if (el instanceof HTMLButtonElement && el.disabled) return false;
      return true;
    });
  }

  function focusItem(index: number) {
    const items = menuItems();
    if (items.length === 0) return;
    const i = ((index % items.length) + items.length) % items.length;
    items[i]?.focus();
  }

  function onPanelKeydown(e: KeyboardEvent) {
    const items = menuItems();
    if (items.length === 0) return;
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const idx = active ? items.indexOf(active) : -1;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      focusItem(idx < 0 ? 0 : idx + 1);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      focusItem(idx < 0 ? items.length - 1 : idx - 1);
      return;
    }
    if (e.key === 'Home') {
      e.preventDefault();
      e.stopPropagation();
      focusItem(0);
      return;
    }
    if (e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      focusItem(items.length - 1);
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && active && items.includes(active)) {
      e.preventDefault();
      e.stopPropagation();
      active.click();
    }
  }

  $effect(() => {
    if (!open) return;

    void tick().then(() => {
      if (!rootEl) return;
      triggerEl =
        rootEl.querySelector<HTMLElement>('[aria-haspopup="menu"], [aria-haspopup="true"]') ??
        null;
      focusItem(0);
    });

    function onPointer(e: PointerEvent) {
      if (rootEl && e.target instanceof Node && rootEl.contains(e.target)) return;
      open = false;
    }
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      open = false;
    }
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
      const restore = triggerEl;
      triggerEl = null;
      if (restore) {
        requestAnimationFrame(() => restore.focus());
      }
    };
  });
</script>

<div class="ui-dropdown {className}" bind:this={rootEl}>
  {@render trigger({ open, toggle, menuId })}
  {#if open}
    <div
      id={menuId}
      class="ui-dropdown-panel ui-dropdown-panel--{align} {panelClass}"
      role={panelRole}
      aria-multiselectable={panelRole === 'listbox' && multiselectable ? true : undefined}
      bind:this={panelEl}
      onkeydown={onPanelKeydown}
    >
      {@render children({ close })}
    </div>
  {/if}
</div>
