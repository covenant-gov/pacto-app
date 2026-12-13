<script lang="ts">
  import { t } from 'svelte-i18n';
  import { TOPIC_GROUPS, localizeTopicGroup, type TopicGroup } from '../../lib/topics/topics';
  import { commonsLists } from '../../lib/commons/commons-lists';

  interface Props {
    categories?: TopicGroup[];
    activeTags?: string[];
    countsByTag?: Record<string, number>;
    onToggleTag?: (tag: string) => void;
    expandAll?: boolean;
    compact?: boolean;
  }

  let {
    categories = TOPIC_GROUPS,
    activeTags = [],
    countsByTag = {},
    onToggleTag = () => {},
    expandAll = false,
    compact = false,
  }: Props = $props();

  let openIds = $state(new Set<string>());

  const activeSet = $derived(new Set(activeTags));
  const muted = $derived(new Set($commonsLists.mutedTags));
  const visibleGroups = $derived(categories.filter((g) => !muted.has(g.slug)));

  function toggle(id: string) {
    const next = new Set(openIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    openIds = next;
  }
</script>

<div class="commons-menu" class:commons-menu-compact={compact} role="group" aria-label={$t('commons.tagMenu.browseTags')}>
  <ul class="commons-menu-list" role="list">
    {#each visibleGroups as group (group.slug)}
      {@const category = localizeTopicGroup($t, group)}
      {@const children = category.children.filter((child) => !muted.has(child.slug))}
      {@const open = expandAll || openIds.has(group.slug)}
      <li class="commons-menu-row">
        <button
          type="button"
          class="commons-menu-cat"
          class:is-open={open}
          aria-expanded={open}
          onclick={() => toggle(group.slug)}
        >
          <span class="commons-menu-cat-title">{category.title}</span>
          <span class="commons-menu-chevron" aria-hidden="true">{open ? '–' : '+'}</span>
        </button>
        {#if open}
          <ul class="commons-menu-children" role="list">
            {#each children as child (child.slug)}
              {@const count = countsByTag[child.slug] ?? 0}
              <li>
                <button
                  type="button"
                  class="commons-menu-child"
                  class:is-active={activeSet.has(child.slug)}
                  aria-pressed={activeSet.has(child.slug)}
                  onclick={() => onToggleTag(child.slug)}
                >
                  {child.title}{#if count > 0}<span class="commons-menu-child-count">{count}</span>{/if}
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </li>
    {/each}
  </ul>
</div>

<style>
  .commons-menu {
    border: 1px solid var(--border-subtle);
    background: var(--bg-panel);
  }

  .commons-menu-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .commons-menu-row {
    border-bottom: 1px solid var(--border-subtle);
  }

  .commons-menu-row:last-child {
    border-bottom: none;
  }

  .commons-menu-cat {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: 14px 16px;
    border: none;
    background: transparent;
    color: var(--text-primary);
    cursor: pointer;
    text-align: left;
  }

  .commons-menu-cat:hover {
    background: var(--bg-hover);
  }

  .commons-menu-cat.is-open {
    background: var(--bg-elevated);
  }

  .commons-menu-cat-title {
    font-size: 0.9375rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .commons-menu-chevron {
    font-size: 1rem;
    font-weight: 600;
    color: var(--text-muted);
    line-height: 1;
  }

  .commons-menu-children {
    list-style: none;
    margin: 0;
    padding: 8px 16px 16px;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .commons-menu-child {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 12px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-base, var(--bg-primary));
    color: var(--text-secondary);
    font-size: 0.8125rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    cursor: pointer;
  }

  .commons-menu-child:hover {
    border-color: var(--text-muted);
    color: var(--text-primary);
  }

  .commons-menu-child.is-active {
    border-color: var(--brand);
    background: var(--brand);
    color: var(--on-brand);
  }

  .commons-menu-child-count {
    font-size: 0.6875rem;
    opacity: 0.85;
  }

  .commons-menu-compact .commons-menu-cat {
    padding: 8px 12px;
  }

  .commons-menu-compact .commons-menu-cat-title {
    font-size: 0.8125rem;
    font-weight: 600;
    letter-spacing: 0.03em;
  }

  .commons-menu-compact .commons-menu-chevron {
    font-size: 0.875rem;
  }

  .commons-menu-compact .commons-menu-children {
    padding: 6px 12px 10px;
    gap: 6px;
  }

  .commons-menu-compact .commons-menu-child {
    padding: 5px 10px;
    font-size: 0.75rem;
    font-weight: 500;
    letter-spacing: 0;
    text-transform: none;
  }
</style>
