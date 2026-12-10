<script lang="ts">
  import { t } from 'svelte-i18n';
  import CommonsTopFilters from './CommonsTopFilters.svelte';
  import CommonsCategoryFocus from './CommonsCategoryFocus.svelte';
  import CommonsTagBrowser from './CommonsTagBrowser.svelte';
  import CommonsTagMenu from './CommonsTagMenu.svelte';
  import CommonsPersonalPanel from './CommonsPersonalPanel.svelte';
  import CommonsEarlyAdopterCta from './CommonsEarlyAdopterCta.svelte';
  import RefreshIconButton from '../ui/RefreshIconButton.svelte';
  import CommonsBroadcastCard from './CommonsBroadcastCard.svelte';
  import {
    DEFAULT_COMMONS_FEED_FILTERS,
    dedupeCommonsBroadcasts,
    isCommonsBroadcastActive,
    prepareCommonsFeed,
    type CommonsAudienceFilter,
    type CommonsBrowseMode,
    type CommonsSubjectFilter,
  } from '../../lib/commons/commons-feed';
  import {
    commonsBroadcasts,
    commonsFeedError,
    commonsFeedSyncing,
    mergeCommonsBroadcastsByTags,
    mergeCommonsBroadcastsByRegion,
  } from '../../lib/commons/commons-prefetch';
  import { commonsLists } from '../../lib/commons/commons-lists';
  import {
    TOPIC_GROUPS,
    filterVisibleTopicGroups,
    getLocalizedTopicGroup,
  } from '../../lib/topics/topics';
  import {
    commonsHiddenRevision,
    getHiddenCommonsBroadcastIds,
    getHiddenCommonsCategoryIds,
    hideCommonsCategory,
  } from '../../lib/commons/commons-hidden';
  import { showToast } from '../../stores/toast';
  import {
    commonsAreaFilterRequest,
    commonsBroadcastModalClosedNonce,
    commonsBundleFilterRequest,
    openCommonsBroadcastModal,
  } from '../../stores/commons-ui';
  import { appConfig } from '../../stores/app-config';

  interface Props {
    onRefresh?: () => void;
    onFeedChanged?: () => void;
  }

  let { onRefresh = () => {}, onFeedChanged = () => {} }: Props = $props();

  let filterTags: string[] = $state([...DEFAULT_COMMONS_FEED_FILTERS.tags]);
  let tagMatch: 'and' | 'or' = $state('and');
  let filterCategoryId: string | null = $state(DEFAULT_COMMONS_FEED_FILTERS.categoryId);
  let focusedCategoryId: string | null = $state(null);
  let browseMode: CommonsBrowseMode = $state('categories');
  let subjectFilter: CommonsSubjectFilter = $state(DEFAULT_COMMONS_FEED_FILTERS.subjectFilter);
  let audienceFilter: CommonsAudienceFilter = $state(DEFAULT_COMMONS_FEED_FILTERS.audienceFilter);
  let filterRegionCode: string | null = $state(null);

  let personalNonce = $state(0);
  let lastModalClosedNonce = 0;
  let tagMenuOpen = $state(false);

  const feedFilters = $derived({
    tags: filterTags,
    tagMatch,
    categoryId: filterCategoryId,
    subjectFilter,
    audienceFilter,
    regionCode: filterRegionCode,
  });
  const mutedTags = $derived(new Set($commonsLists.mutedTags));
  const hiddenBroadcastIds = $derived.by(() => {
    $commonsHiddenRevision;
    return getHiddenCommonsBroadcastIds();
  });
  const hiddenCategoryIds = $derived.by(() => {
    $commonsHiddenRevision;
    return new Set(getHiddenCommonsCategoryIds());
  });
  const visibleCategories = $derived(filterVisibleTopicGroups(TOPIC_GROUPS, hiddenCategoryIds));
  const filteredBroadcasts = $derived(
    prepareCommonsFeed($commonsBroadcasts, feedFilters, hiddenBroadcastIds, mutedTags)
  );
  const latestBroadcasts = $derived(
    prepareCommonsFeed(
      $commonsBroadcasts,
      { tags: [], categoryId: null, subjectFilter, audienceFilter },
      hiddenBroadcastIds,
      mutedTags
    )
  );
  const hasTagFilters = $derived(
    filterTags.length > 0 || filterCategoryId != null || focusedCategoryId != null
  );
  const hasFilters = $derived(
    hasTagFilters ||
      filterRegionCode != null ||
      subjectFilter !== 'both' ||
      audienceFilter !== 'any'
  );
  const showTileGrid = $derived(
    browseMode === 'categories' && !tagMenuOpen && focusedCategoryId == null && !hasTagFilters
  );
  const categoryAllMode = $derived(
    focusedCategoryId != null && filterCategoryId != null && filterTags.length === 0
  );
  const focusedCategoryTitle = $derived.by(() => {
    const catId = focusedCategoryId;
    return catId ? (getLocalizedTopicGroup($t, catId)?.title ?? catId.toUpperCase()) : null;
  });

  const countsByTag = $derived.by(() => {
    const counts: Record<string, number> = {};
    const active = dedupeCommonsBroadcasts($commonsBroadcasts).filter(
      (b) => isCommonsBroadcastActive(b) && !hiddenBroadcastIds.has(b.eventId)
    );
    for (const b of active) {
      for (const tag of b.tags) {
        counts[tag] = (counts[tag] ?? 0) + 1;
      }
    }
    return counts;
  });

  function handleHideCategory(categoryId: string, title: string) {
    hideCommonsCategory(categoryId);
    showToast($t('commons.tagBrowser.hideToast', { values: { title } }));
  }

  function applyAreaFilters(request: {
    tags?: string[];
    categoryId?: string | null;
    regionCode?: string | null;
    tagMatch?: 'and' | 'or';
    subjectFilter?: CommonsSubjectFilter;
  }) {
    browseMode = 'categories';
    focusedCategoryId = null;
    tagMenuOpen = false;
    if (request.categoryId) {
      focusedCategoryId = request.categoryId;
      filterCategoryId = request.categoryId;
      filterTags = [];
      tagMatch = 'and';
    } else if (request.tags && request.tags.length > 0) {
      filterCategoryId = null;
      filterTags = [...request.tags];
      tagMatch = request.tagMatch ?? 'and';
    }
    if (request.regionCode !== undefined) {
      filterRegionCode = request.regionCode ?? null;
    }
    if (request.subjectFilter) {
      subjectFilter = request.subjectFilter;
    }
  }

  $effect(() => {
    if (filterTags.length === 0) return;
    void mergeCommonsBroadcastsByTags(filterTags);
  });

  $effect(() => {
    if (!filterRegionCode) return;
    void mergeCommonsBroadcastsByRegion(filterRegionCode);
  });

  $effect(() => {
    const request = $commonsAreaFilterRequest;
    if (!request) return;
    commonsAreaFilterRequest.set(null);
    applyAreaFilters(request);
  });

  $effect(() => {
    const request = $commonsBundleFilterRequest;
    if (!request || request.tags.length === 0) return;
    commonsBundleFilterRequest.set(null);
    applyAreaFilters({ tags: request.tags, tagMatch: 'or' });
  });

  function selectCategory(categoryId: string) {
    browseMode = 'categories';
    tagMenuOpen = false;
    focusedCategoryId = categoryId;
    filterCategoryId = categoryId;
    filterTags = [];
    tagMatch = 'and';
  }

  function clearCategoryFocus() {
    focusedCategoryId = null;
    filterCategoryId = null;
    filterTags = [];
    tagMatch = 'and';
  }

  function toggleFocusedCategoryTag(tag: string) {
    if (!focusedCategoryId) return;

    if (filterCategoryId != null) {
      filterCategoryId = null;
      filterTags = [tag];
      tagMatch = 'and';
      return;
    }

    if (filterTags.includes(tag)) {
      filterTags = filterTags.filter((t) => t !== tag);
      if (filterTags.length === 0) {
        filterCategoryId = focusedCategoryId;
      }
      return;
    }

    if (filterTags.length >= $appConfig.commonsMaxTags) return;
    tagMatch = 'and';
    filterTags = [...filterTags, tag];
  }

  function removeFilterTag(tag: string) {
    filterTags = filterTags.filter((t) => t !== tag);
    if (filterTags.length === 0 && focusedCategoryId) {
      filterCategoryId = focusedCategoryId;
    }
  }

  function selectFocusedTag(tag: string) {
    browseMode = 'categories';
    focusedCategoryId = null;
    filterCategoryId = null;
    if (filterTags.includes(tag)) {
      filterTags = filterTags.filter((t) => t !== tag);
      return;
    }
    if (filterTags.length >= $appConfig.commonsMaxTags) return;
    tagMatch = 'and';
    filterTags = [...filterTags, tag];
  }

  $effect(() => {
    if ($commonsBroadcastModalClosedNonce !== lastModalClosedNonce) {
      lastModalClosedNonce = $commonsBroadcastModalClosedNonce;
      personalNonce += 1;
      onFeedChanged();
    }
  });
</script>

<header class="commons-header">
  <div class="commons-header-row">
    <h1 id="commons-feed-heading" class="commons-title">{$t('commons.areas.broadcasts')}</h1>
    <RefreshIconButton
      disabled={$commonsFeedSyncing}
      spinning={$commonsFeedSyncing}
      ariaLabel={$commonsFeedSyncing ? $t('commons.view.refreshSyncing') : $t('commons.view.refresh')}
      onclick={onRefresh}
    />
  </div>
</header>

<CommonsPersonalPanel
  refreshKey={personalNonce}
  onBroadcast={openCommonsBroadcastModal}
  onChanged={() => {
    personalNonce += 1;
    onFeedChanged();
  }}
/>

<CommonsEarlyAdopterCta />

<CommonsTopFilters
  bind:tags={filterTags}
  bind:categoryId={filterCategoryId}
  bind:subjectFilter
  bind:audienceFilter
  bind:regionCode={filterRegionCode}
  bind:tagMenuOpen
  bind:focusedCategoryId
  bind:browseMode
  onRemoveTag={removeFilterTag}
  onClearCategory={clearCategoryFocus}
/>

{#if $commonsFeedError}
  <p class="commons-state commons-state-error" role="alert">{$commonsFeedError}</p>
{/if}

{#if tagMenuOpen}
  <CommonsTagMenu activeTags={filterTags} {countsByTag} onToggleTag={selectFocusedTag} />
{:else if browseMode === 'latest'}
  {#if $commonsFeedSyncing && $commonsBroadcasts.length === 0}
    <p class="commons-state muted" role="status">{$t('commons.view.loading')}</p>
  {:else if latestBroadcasts.length === 0}
    <p class="commons-state muted" role="status">{$t('commons.view.noMatches')}</p>
  {:else}
    <ul class="commons-results" role="feed" aria-busy={$commonsFeedSyncing}>
      {#each latestBroadcasts as broadcast (broadcast.eventId)}
        <li>
          <CommonsBroadcastCard {broadcast} />
        </li>
      {/each}
    </ul>
  {/if}
{:else if focusedCategoryId}
  <CommonsCategoryFocus
    categoryId={focusedCategoryId}
    {categoryAllMode}
    activeTags={filterTags}
    {countsByTag}
    onToggleTag={toggleFocusedCategoryTag}
    onClearFocus={clearCategoryFocus}
  />

  {#if $commonsFeedSyncing && $commonsBroadcasts.length === 0}
    <p class="commons-state muted" role="status">{$t('commons.view.loading')}</p>
  {:else if filteredBroadcasts.length === 0}
    <p class="commons-state muted" role="status">{$t('commons.view.noMatches')}</p>
    <p class="commons-state-hint muted">
      {$t('commons.view.categoryHint', { values: { categoryTitle: focusedCategoryTitle } })}
    </p>
  {:else}
    <ul class="commons-results" role="feed" aria-busy={$commonsFeedSyncing}>
      {#each filteredBroadcasts as broadcast (broadcast.eventId)}
        <li>
          <CommonsBroadcastCard {broadcast} />
        </li>
      {/each}
    </ul>
  {/if}
{:else if hasFilters}
  {#if $commonsFeedSyncing && $commonsBroadcasts.length === 0}
    <p class="commons-state muted" role="status">{$t('commons.view.loading')}</p>
  {:else if filteredBroadcasts.length === 0}
    <p class="commons-state muted" role="status">{$t('commons.view.noMatches')}</p>
    <p class="commons-state-hint muted">
      {$t('commons.view.narrowHint')}
    </p>
  {:else}
    <ul class="commons-results" role="feed" aria-busy={$commonsFeedSyncing}>
      {#each filteredBroadcasts as broadcast (broadcast.eventId)}
        <li>
          <CommonsBroadcastCard {broadcast} />
        </li>
      {/each}
    </ul>
  {/if}
{:else if showTileGrid}
  <CommonsTagBrowser
    categories={visibleCategories}
    activeCategoryId={null}
    {countsByTag}
    onSelectCategory={selectCategory}
    onHideCategory={handleHideCategory}
  />
{/if}

<style>
  .commons-header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .commons-title {
    margin: 0;
    font-size: 1.75rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: var(--text-primary);
  }

  .commons-results {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 4px;
  }

  .commons-state {
    margin: 24px 0 0;
    font-size: 0.9375rem;
    text-align: center;
  }

  .commons-state-error {
    color: var(--danger, #e55);
  }

  .commons-state-hint {
    margin: 4px 0 0;
    font-size: 0.8125rem;
    text-align: center;
  }

  .muted {
    color: var(--text-muted);
  }
</style>
