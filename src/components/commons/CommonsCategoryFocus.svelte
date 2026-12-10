<script lang="ts">
  import { t } from 'svelte-i18n';
  import { getTopicGroup, localizeTopicGroup } from '../../lib/topics/topics';
  import TopicArt from './TopicArt.svelte';
  import TopicChip from './TopicChip.svelte';
  import { commonsLists } from '../../lib/commons/commons-lists';

  interface Props {
    categoryId: string;
    categoryAllMode?: boolean;
    activeTags?: string[];
    countsByTag?: Record<string, number>;
    onToggleTag?: (tag: string) => void;
    onClearFocus?: () => void;
  }

  let {
    categoryId,
    categoryAllMode = false,
    activeTags = [],
    countsByTag = {},
    onToggleTag = () => {},
    onClearFocus = () => {},
  }: Props = $props();

  const localizedCategory = $derived.by(() => {
    const group = getTopicGroup(categoryId);
    return group ? localizeTopicGroup($t, group) : null;
  });
  const activeSet = $derived(new Set(activeTags));
  const visibleChildren = $derived(
    (localizedCategory?.children ?? []).filter((child) => !$commonsLists.mutedTags.includes(child.slug))
  );
</script>

{#if localizedCategory}
  <div class="commons-category-focus" role="region" aria-label={$t('commons.categoryFocus.tagsAria', { values: { title: localizedCategory.title } })}>
    <div class="commons-category-focus-tile-wrap">
      <button
        type="button"
        class="commons-category-focus-tile"
        aria-label={$t('commons.categoryFocus.closeAria', { values: { title: localizedCategory.title } })}
        onclick={onClearFocus}
      >
        <TopicArt variant="tile" slug={localizedCategory.slug} title={localizedCategory.title} />
      </button>
    </div>

    <ul class="commons-category-focus-tags" role="list">
      {#each visibleChildren as child (child.slug)}
        {@const count = countsByTag[child.slug] ?? 0}
        {@const isActive = !categoryAllMode && activeSet.has(child.slug)}
        <li>
          <button
            type="button"
            class="commons-category-focus-tag"
            class:is-active={isActive}
            aria-pressed={isActive}
            onclick={() => onToggleTag(child.slug)}
          >
            <TopicChip slug={child.slug} label={child.title} />
            {#if count > 0}<span class="commons-category-focus-tag-count">{count}</span>{/if}
          </button>
        </li>
      {/each}
    </ul>
  </div>
{/if}

<style>
  .commons-category-focus {
    display: flex;
    align-items: flex-start;
    gap: 16px;
  }

  .commons-category-focus-tile-wrap {
    flex: 0 0 min(280px, 42%);
    max-width: 320px;
    min-width: 200px;
  }

  .commons-category-focus-tile {
    position: relative;
    display: block;
    width: 100%;
    aspect-ratio: 16 / 10;
    border: none;
    padding: 0;
    margin: 0;
    overflow: hidden;
    cursor: pointer;
    background: transparent;
    text-align: left;
  }

  .commons-category-focus-tile:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .commons-category-focus-tags {
    list-style: none;
    margin: 0;
    padding: 8px 0;
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-content: flex-start;
    gap: 8px;
  }

  .commons-category-focus-tag {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 12px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-base, var(--bg-primary));
    color: var(--text-secondary);
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
  }

  .commons-category-focus-tag:hover {
    border-color: var(--text-muted);
    color: var(--text-primary);
  }

  .commons-category-focus-tag.is-active {
    border-color: var(--brand);
    background: var(--brand);
    color: var(--on-brand);
  }

  .commons-category-focus-tag-count {
    font-size: 0.6875rem;
    opacity: 0.85;
  }
</style>
