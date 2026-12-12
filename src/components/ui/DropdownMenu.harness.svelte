<script lang="ts">
  /* Test-only harness; English labels are intentional. */
  /* eslint-disable @intlify/svelte/no-raw-text */
  import DropdownMenu from './DropdownMenu.svelte';

  let {
    onSelect = (_id: string) => {},
  }: {
    onSelect?: (id: string) => void;
  } = $props();
</script>

<DropdownMenu align="end" panelClass="ui-dropdown-panel--list">
  {#snippet trigger({ open, toggle, menuId })}
    <button
      type="button"
      aria-haspopup="menu"
      aria-expanded={open}
      aria-controls={open ? menuId : undefined}
      aria-label="Open menu"
      onclick={toggle}
    >
      Open
    </button>
  {/snippet}
  {#snippet children({ close })}
    <button
      type="button"
      class="ui-dropdown-item"
      role="menuitem"
      onclick={() => {
        onSelect('alpha');
        close();
      }}
    >
      Alpha
    </button>
    <button
      type="button"
      class="ui-dropdown-item"
      role="menuitem"
      onclick={() => {
        onSelect('beta');
        close();
      }}
    >
      Beta
    </button>
  {/snippet}
</DropdownMenu>
