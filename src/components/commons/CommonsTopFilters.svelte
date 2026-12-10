<script lang="ts">
  import { t, locale } from 'svelte-i18n';
  import type {
    CommonsAudienceFilter,
    CommonsBrowseMode,
    CommonsSubjectFilter,
  } from '../../lib/commons/commons-feed';
  import { getLocalizedTopicGroup } from '../../lib/topics/topics';
  import { displayName } from '../../lib/commons/regions';
  import TopicChip from './TopicChip.svelte';
  import CommonsRegionPicker from './CommonsRegionPicker.svelte';

  interface Props {
    tags?: string[];
    categoryId?: string | null;
    focusedCategoryId?: string | null;
    browseMode?: CommonsBrowseMode;
    subjectFilter?: CommonsSubjectFilter;
    audienceFilter?: CommonsAudienceFilter;
    regionCode?: string | null;
    /** Whether the focused tag (genre) menu is open; hides the passive tiles. */
    tagMenuOpen?: boolean;
    onRemoveTag?: (tag: string) => void;
    onClearCategory?: () => void;
  }

  let {
    tags = $bindable([]),
    categoryId = $bindable(null),
    focusedCategoryId = $bindable(null),
    browseMode = $bindable('categories'),
    subjectFilter = $bindable('both'),
    audienceFilter = $bindable('any'),
    regionCode = $bindable(null as string | null),
    tagMenuOpen = $bindable(false),
    onRemoveTag = undefined,
    onClearCategory = undefined,
  }: Props = $props();

  const categoryLabel = $derived(
    categoryId ? (getLocalizedTopicGroup($t, categoryId)?.title ?? categoryId) : null
  );
  const localeCode = $derived(($locale ?? 'en').toString());
  const regionLabel = $derived(regionCode ? displayName(regionCode, localeCode) : '');

  function removeTag(tag: string) {
    if (onRemoveTag) onRemoveTag(tag);
    else tags = tags.filter((t) => t !== tag);
  }

  function removeCategory() {
    if (onClearCategory) onClearCategory();
    else {
      categoryId = null;
      focusedCategoryId = null;
    }
  }

  function toggleMenu() {
    if (tagMenuOpen) {
      tagMenuOpen = false;
      return;
    }
    browseMode = 'categories';
    tagMenuOpen = true;
    categoryId = null;
    focusedCategoryId = null;
  }

  /** Collapse tag library; keep selected tags and show results. */
  function runTagSearch() {
    tagMenuOpen = false;
    browseMode = 'categories';
  }

  function showLatest() {
    browseMode = 'latest';
    tags = [];
    categoryId = null;
    focusedCategoryId = null;
    tagMenuOpen = false;
  }

  // Categories = the default grid view; clears tag/category filters only.
  function showCategories() {
    browseMode = 'categories';
    tags = [];
    categoryId = null;
    focusedCategoryId = null;
    tagMenuOpen = false;
  }

  /** Tag-library search (not category drill-down). */
  const isTagLibrarySearch = $derived(tags.length > 0 && categoryId == null && focusedCategoryId == null);

  const isLatestActive = $derived(browseMode === 'latest' && !tagMenuOpen);
  const isCategoriesActive = $derived(browseMode === 'categories' && !tagMenuOpen && !isTagLibrarySearch);
  const isTagsActive = $derived(tagMenuOpen && tags.length === 0);
  const isSearchActive = $derived((tagMenuOpen && tags.length > 0) || isTagLibrarySearch);
  const showSearchButton = $derived(tagMenuOpen || isTagLibrarySearch);
</script>

<div class="commons-filters" role="search">
  <div class="commons-filters-tags">
    <button
      type="button"
      class="commons-filters-browse"
      class:is-open={isLatestActive}
      onclick={showLatest}
    >
      {$t('commons.topFilters.latest')}
    </button>
    <button
      type="button"
      class="commons-filters-browse"
      class:is-open={isCategoriesActive}
      onclick={showCategories}
    >
      {$t('commons.topFilters.categories')}
    </button>
    <button
      type="button"
      class="commons-filters-browse"
      class:is-open={isTagsActive}
      aria-expanded={tagMenuOpen}
      onclick={toggleMenu}
    >
      {$t('commons.topFilters.tags')}
      <span class="commons-filters-browse-chevron" aria-hidden="true">{tagMenuOpen ? '–' : '+'}</span>
    </button>
    {#if showSearchButton}
      <button
        type="button"
        class="commons-filters-browse commons-filters-search"
        class:is-open={isSearchActive}
        onclick={runTagSearch}
      >
        {$t('commons.topFilters.search')}
      </button>
    {/if}

    {#if categoryLabel}
      <ul class="commons-filters-chips" role="list">
        <li>
          <span class="commons-filters-chip commons-filters-chip-category">{$t('commons.topFilters.allCategory', { values: { categoryLabel } })}</span>
          <button
            type="button"
            class="commons-filters-chip-remove"
            aria-label={$t('commons.topFilters.removeCategoryFilter', { values: { categoryLabel } })}
            onclick={removeCategory}
          >
            ×
          </button>
        </li>
      </ul>
    {:else if tags.length > 0}
      <ul class="commons-filters-chips" role="list">
        {#each tags as tag (tag)}
          <li>
            <span class="commons-filters-chip"><TopicChip slug={tag} /></span>
            <button
              type="button"
              class="commons-filters-chip-remove"
              aria-label={$t('commons.topFilters.removeTagFilter', { values: { tag } })}
              onclick={() => removeTag(tag)}
            >
              ×
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    {#if regionCode}
      <ul class="commons-filters-chips" role="list">
        <li>
          <span class="commons-filters-chip">{regionLabel}</span>
          <button
            type="button"
            class="commons-filters-chip-remove"
            aria-label={$t('commons.topFilters.removeRegionFilter', { values: { region: regionLabel } })}
            onclick={() => (regionCode = null)}
          >
            ×
          </button>
        </li>
      </ul>
    {/if}
  </div>

  <div class="commons-filters-controls">
    <div class="commons-segmented" role="radiogroup" aria-label={$t('commons.topFilters.subjectAria')}>
      <label class="commons-segmented-option">
        <input type="radio" name="subject-filter" value="both" bind:group={subjectFilter} />
        <span>{$t('commons.topFilters.all')}</span>
      </label>
      <label class="commons-segmented-option">
        <input type="radio" name="subject-filter" value="squads" bind:group={subjectFilter} />
        <span>{$t('commons.topFilters.squads')}</span>
      </label>
      <label class="commons-segmented-option">
        <input type="radio" name="subject-filter" value="users" bind:group={subjectFilter} />
        <span>{$t('commons.topFilters.users')}</span>
      </label>
    </div>

    <div class="commons-segmented" role="radiogroup" aria-label={$t('commons.topFilters.audienceAria')}>
      <label class="commons-segmented-option">
        <input type="radio" name="audience-filter" value="any" bind:group={audienceFilter} />
        <span>{$t('commons.topFilters.all')}</span>
      </label>
      <label class="commons-segmented-option">
        <input type="radio" name="audience-filter" value="new_user" bind:group={audienceFilter} />
        <span>{$t('commons.topFilters.new')}</span>
      </label>
      <label class="commons-segmented-option">
        <input type="radio" name="audience-filter" value="active_user" bind:group={audienceFilter} />
        <span>{$t('commons.topFilters.active')}</span>
      </label>
    </div>

    <div class="commons-filters-region">
      <CommonsRegionPicker
        bind:value={regionCode}
        strictLevels={false}
        placeholder={$t('commons.topFilters.region')}
      />
    </div>
  </div>
</div>

<style>
  .commons-filters {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px 16px;
    padding: 12px 0;
  }

  .commons-filters-tags {
    min-width: 0;
    flex: 1 1 280px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }

  .commons-filters-browse {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
    padding: 8px 14px;
    border-radius: 8px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    color: var(--text-secondary);
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
  }

  .commons-filters-browse.is-open {
    border-color: var(--brand);
    color: var(--text-primary);
  }

  .commons-filters-browse-chevron {
    font-size: 1rem;
    line-height: 1;
    color: var(--text-muted);
  }

  .commons-filters-chips {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .commons-filters-chips li {
    display: inline-flex;
    align-items: center;
    gap: 2px;
  }

  .commons-filters-chip {
    font-size: 0.8125rem;
    padding: 3px 10px;
    border-radius: 999px;
    background: var(--bg-elevated);
    border: 1px solid var(--border-subtle);
    color: var(--text-secondary);
  }

  .commons-filters-chip-category {
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .commons-filters-chip-remove {
    border: none;
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
    font-size: 1rem;
    line-height: 1;
    padding: 0 2px;
  }

  .commons-filters-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }

  .commons-filters-region {
    min-width: 180px;
    max-width: 240px;
  }

  .commons-segmented {
    display: inline-flex;
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    overflow: hidden;
  }

  .commons-segmented-option {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 7px 12px;
    font-size: 0.8125rem;
    color: var(--text-secondary);
    cursor: pointer;
    border-right: 1px solid var(--border-subtle);
  }

  .commons-segmented-option:last-child {
    border-right: none;
  }

  .commons-segmented-option:has(input:checked) {
    background: var(--brand);
    color: var(--on-brand);
  }

  .commons-segmented-option input {
    position: absolute;
    opacity: 0;
    width: 0;
    height: 0;
  }
</style>
