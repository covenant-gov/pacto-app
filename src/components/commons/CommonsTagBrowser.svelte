<script lang="ts">
  import { t } from 'svelte-i18n';
  import {
    TOPIC_GROUPS,
    localizeTopicGroup,
    topicGroupLiveCount,
    type TopicGroup,
  } from '../../lib/topics/topics';
  import HideIconButton from '../ui/HideIconButton.svelte';
  import TopicArt from './TopicArt.svelte';
  import { commonsLists } from '../../lib/commons/commons-lists';

  interface Props {
    categories?: TopicGroup[];
    activeCategoryId?: string | null;
    countsByTag?: Record<string, number>;
    onSelectCategory?: (categoryId: string) => void;
    onHideCategory?: (categoryId: string, title: string) => void;
  }

  let {
    categories = TOPIC_GROUPS,
    activeCategoryId = null,
    countsByTag = {},
    onSelectCategory = () => {},
    onHideCategory,
  }: Props = $props();

  const muted = $derived(new Set($commonsLists.mutedTags));
  const visible = $derived(categories.filter((g) => !muted.has(g.slug)));
</script>

<div class="commons-browser">
  <ul class="commons-browser-grid" role="list">
    {#each visible as group (group.slug)}
      {@const category = localizeTopicGroup($t, group)}
      {@const count = topicGroupLiveCount(group, countsByTag)}
      {@const isActive = activeCategoryId === group.slug}
      <li>
        <button
          type="button"
          class="commons-browser-tile"
          class:commons-browser-tile-active={isActive}
          aria-pressed={isActive}
          onclick={() => onSelectCategory(category.slug)}
        >
          <TopicArt variant="tile" slug={category.slug} title={category.title} />
          <span class="commons-browser-desc">{category.description}</span>
          {#if count > 0}
            <span class="commons-browser-badge">{$t('commons.tagBrowser.liveBadge', { values: { count } })}</span>
          {/if}
        </button>
        {#if onHideCategory}
          <div class="commons-browser-hide-wrap">
            <HideIconButton
              ariaLabel={$t('commons.tagBrowser.hideAria', { values: { title: category.title } })}
              title={$t('commons.tagBrowser.hideAria', { values: { title: category.title } })}
              onclick={() => onHideCategory(category.slug, category.title)}
            />
          </div>
        {/if}
      </li>
    {/each}
  </ul>
</div>

<style>
  .commons-browser {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .commons-browser-grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 4px;
  }

  .commons-browser-grid li {
    position: relative;
  }

  .commons-browser-hide-wrap {
    position: absolute;
    top: 10px;
    left: 10px;
    z-index: 5;
  }

  .commons-browser-tile {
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

  .commons-browser-tile:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .commons-browser-desc {
    position: absolute;
    left: 16px;
    right: 16px;
    bottom: 14px;
    z-index: 2;
    font-size: 0.8125rem;
    line-height: 1.4;
    text-align: center;
    color: var(--text-secondary);
    margin: 0;
    opacity: 0;
    transform: translateY(6px);
    transition: opacity 0.15s ease, transform 0.15s ease;
    pointer-events: none;
  }

  .commons-browser-tile:hover .commons-browser-desc,
  .commons-browser-tile:focus-visible .commons-browser-desc {
    opacity: 0.95;
    transform: translateY(0);
  }

  .commons-browser-badge {
    position: absolute;
    top: 10px;
    right: 10px;
    z-index: 5;
    font-size: 0.6875rem;
    font-weight: 600;
    padding: 3px 8px;
    border-radius: 999px;
    background: var(--brand);
    color: var(--on-brand);
  }
</style>
