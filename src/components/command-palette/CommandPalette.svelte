<script lang="ts">
  import { t } from 'svelte-i18n';
  import type { PaletteSection } from '../../lib/command-palette/items';

  let {
    query = $bindable(''),
    sections,
    activeIndex,
    onMove,
    onPick,
  }: {
    query?: string;
    sections: PaletteSection[];
    activeIndex: number;
    onMove: (delta: number) => void;
    onPick: (index: number) => void;
  } = $props();

  let flat = $derived(sections.flatMap((section) => section.items));
  let safeIndex = $derived(flat.length === 0 ? 0 : Math.min(activeIndex, flat.length - 1));
  let indexById = $derived.by(() => {
    const map = new Map<string, number>();
    flat.forEach((item, index) => map.set(item.id, index));
    return map;
  });
  let activeId = $derived(flat.length > 0 ? `palette-opt-${safeIndex}` : undefined);

  function onKey(event: KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      onMove(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      onMove(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      onPick(safeIndex);
    }
  }

  $effect(() => {
    const id = activeId;
    if (!id) return;
    document.getElementById(id)?.scrollIntoView({ block: 'nearest' });
  });
</script>

<h2 id="command-palette-title" class="sr-only">{$t('commandPalette.title')}</h2>
<input
  id="command-palette-input"
  class="palette-input"
  role="combobox"
  type="text"
  autocomplete="off"
  spellcheck="false"
  placeholder={$t('commandPalette.placeholder')}
  aria-label={$t('commandPalette.placeholder')}
  aria-expanded="true"
  aria-controls="command-palette-listbox"
  aria-activedescendant={activeId}
  aria-autocomplete="list"
  bind:value={query}
  oninput={() => onMove(0)}
  onkeydown={onKey}
/>
<div id="command-palette-listbox" class="palette-list" role="listbox" aria-label={$t('commandPalette.title')}>
  {#if flat.length === 0}
    <p class="palette-empty">{$t('commandPalette.empty')}</p>
  {:else}
    {#each sections as section (section.id)}
      <div class="palette-group" role="group" aria-label={section.label}>
        <div class="palette-group-label">{section.label}</div>
        {#each section.items as item (item.id)}
          {@const index = indexById.get(item.id) ?? 0}
          <div
            id="palette-opt-{index}"
            class="palette-option"
            class:active={index === safeIndex}
            role="option"
            aria-selected={index === safeIndex}
          >
            <button type="button" class="palette-option-button" tabindex="-1" onclick={() => onPick(index)}>
              <span class="palette-option-label">{item.label}</span>
              {#if item.hint}
                <span class="palette-option-hint">{item.hint}</span>
              {/if}
            </button>
          </div>
        {/each}
      </div>
    {/each}
  {/if}
</div>

<style>
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .palette-input {
    width: 100%;
    box-sizing: border-box;
    padding: 10px 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-panel);
    color: var(--text-primary);
    font: inherit;
    font-size: 0.9375rem;
  }

  .palette-input:focus {
    outline: 2px solid var(--brand);
    outline-offset: 1px;
  }

  .palette-list {
    margin-top: 8px;
    max-height: min(420px, 50vh);
    overflow-y: auto;
  }

  .palette-empty {
    margin: 12px 4px;
    color: var(--text-muted);
    font-size: 0.875rem;
  }

  .palette-group-label {
    padding: 8px 8px 4px;
    color: var(--text-muted);
    font-size: 0.75rem;
    font-weight: 600;
  }

  .palette-option-button {
    display: flex;
    align-items: baseline;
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

  .palette-option.active .palette-option-button,
  .palette-option-button:hover {
    background: var(--bg-hover);
  }

  .palette-option-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .palette-option-hint {
    flex-shrink: 0;
    max-width: 46%;
    overflow: hidden;
    color: var(--text-muted);
    font-size: 0.75rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
