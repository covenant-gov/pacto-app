<script lang="ts">
  import type { Component, Snippet } from 'svelte';
  import { t } from 'svelte-i18n';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';

  let {
    title,
    counts = '',
    collapsed = false,
    panelId,
    icon: Icon = undefined,
    ontoggle,
    children,
  }: {
    title: string;
    counts?: string;
    collapsed?: boolean;
    panelId: string;
    icon?: Component;
    ontoggle: () => void;
    children: Snippet;
  } = $props();

  let toggleLabel = $derived(
    $t(collapsed ? 'messaging.dm.navbar.expandSectionAria' : 'messaging.dm.navbar.collapseSectionAria', {
      values: { section: title },
    }),
  );
</script>

<section class="dm-section" class:collapsed aria-labelledby="{panelId}-heading">
  <h3 id="{panelId}-heading" class="dm-section-title">
    <button
      type="button"
      class="dm-section-toggle"
      aria-expanded={!collapsed}
      aria-controls={panelId}
      aria-label={toggleLabel}
      onclick={ontoggle}
    >
      <span class="dm-section-chevron" class:open={!collapsed}>
        <ChevronDown size={16} aria-hidden="true" />
      </span>
      {#if Icon}
        <Icon size={14} aria-hidden="true" />
      {/if}
      <span class="dm-section-label">{title}</span>
      {#if counts}
        <span class="dm-section-counts">{counts}</span>
      {/if}
    </button>
  </h3>
  <div id={panelId} class="dm-section-panel" hidden={collapsed}>
    {@render children()}
  </div>
</section>

<style>
  .dm-section {
    min-width: 0;
  }

  .dm-section-title {
    margin: 0;
    font-size: inherit;
    font-weight: inherit;
  }

  .dm-section-toggle {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 6px 12px;
    margin: 0;
    border: none;
    background: transparent;
    font: inherit;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--text-muted);
    cursor: pointer;
    text-align: left;
    border-radius: 4px;
    outline: none;
  }

  .dm-section-toggle:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }

  .dm-section-toggle:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: -2px;
  }

  .dm-section-chevron {
    display: inline-flex;
    flex-shrink: 0;
    transform: rotate(-90deg);
    transition: transform 0.15s ease;
  }

  .dm-section-chevron.open {
    transform: rotate(0deg);
  }

  @media (prefers-reduced-motion: reduce) {
    .dm-section-chevron {
      transition: none;
    }
  }

  .dm-section-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dm-section-counts {
    margin-left: auto;
    flex-shrink: 0;
    font-weight: 600;
    color: var(--text-muted);
  }

  .dm-section-panel[hidden] {
    display: none;
  }
</style>
