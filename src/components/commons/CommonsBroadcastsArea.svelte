<script lang="ts">
  import { t, locale } from 'svelte-i18n';
  import CommonsLiveSquareRail from './CommonsLiveSquareRail.svelte';
  import CommonsHereNowRow from './CommonsHereNowRow.svelte';
  import CommonsEarlyAdopterCta from './CommonsEarlyAdopterCta.svelte';
  import RefreshIconButton from '../ui/RefreshIconButton.svelte';
  import CommonsBroadcastCard from './CommonsBroadcastCard.svelte';
  import {
    DEFAULT_COMMONS_FEED_FILTERS,
    prepareCommonsFeed,
    type CommonsAudienceFilter,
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
    commonsHiddenRevision,
    getHiddenCommonsBroadcastIds,
  } from '../../lib/commons/commons-hidden';
  import {
    commonsAreaFilterRequest,
    commonsBroadcastModalClosedNonce,
    commonsBundleFilterRequest,
    openCommonsBroadcastModal,
  } from '../../stores/commons-ui';
  import { appConfig } from '../../stores/app-config';
  import {
    liveSquareToFeedFilters,
    pickHereNow,
    type CommonsLiveSquareFilter,
  } from '../../lib/commons/commons-live-square';
  import type { CommonsBroadcastDto } from '../../lib/commons/types';
  import { displayName, resolveRegion } from '../../lib/commons/regions';
  import { getTopicGroup, getLocalizedTopicGroup } from '../../lib/topics/topics';

  interface Props {
    onRefresh?: () => void;
    onFeedChanged?: () => void;
  }

  let { onRefresh = () => {}, onFeedChanged = () => {} }: Props = $props();

  let filterTags: string[] = $state([...DEFAULT_COMMONS_FEED_FILTERS.tags]);
  let tagMatch: 'and' | 'or' = $state('and');
  let filterCategoryId: string | null = $state(DEFAULT_COMMONS_FEED_FILTERS.categoryId);
  let filterRegionCode: string | null = $state(null);
  let liveFilter: CommonsLiveSquareFilter = $state('all');

  let personalNonce = $state(0);
  let lastModalClosedNonce = 0;
  let focusedEventId: string | null = $state(null);

  const squareFilters = $derived(liveSquareToFeedFilters(liveFilter));
  const subjectFilter = $derived(squareFilters.subjectFilter);
  const audienceFilter = $derived(squareFilters.audienceFilter);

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
  const filteredBroadcasts = $derived(
    prepareCommonsFeed($commonsBroadcasts, feedFilters, hiddenBroadcastIds, mutedTags)
  );
  const hereNow = $derived(pickHereNow(filteredBroadcasts));
  const hasFilters = $derived(
    filterTags.length > 0 ||
      filterCategoryId != null ||
      filterRegionCode != null ||
      liveFilter !== 'all'
  );

  const categoryChipLabel = $derived.by(() => {
    if (!filterCategoryId) return null;
    return getLocalizedTopicGroup($t, filterCategoryId)?.title ?? getTopicGroup(filterCategoryId)?.slug ?? filterCategoryId;
  });

  const regionChipLabel = $derived.by(() => {
    if (!filterRegionCode) return null;
    return resolveRegion(filterRegionCode)
      ? displayName(filterRegionCode, $locale ?? 'en')
      : filterRegionCode;
  });

  function applyAreaFilters(request: {
    tags?: string[];
    categoryId?: string | null;
    regionCode?: string | null;
    tagMatch?: 'and' | 'or';
    subjectFilter?: CommonsSubjectFilter;
    audienceFilter?: CommonsAudienceFilter;
  }) {
    if (request.categoryId) {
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
    if (request.subjectFilter === 'squads') {
      liveFilter = 'squads';
    } else if (request.audienceFilter === 'new_user' || request.subjectFilter === 'users') {
      liveFilter = request.audienceFilter === 'new_user' ? 'new_here' : 'all';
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

  function toggleTag(tag: string) {
    if (filterTags.includes(tag)) {
      filterTags = filterTags.filter((t) => t !== tag);
      return;
    }
    if (filterTags.length >= $appConfig.commonsMaxTags) return;
    filterCategoryId = null;
    tagMatch = 'and';
    filterTags = [...filterTags, tag];
  }

  function removeFilterTag(tag: string) {
    filterTags = filterTags.filter((t) => t !== tag);
  }

  function clearCategory() {
    filterCategoryId = null;
  }

  function clearRegion() {
    filterRegionCode = null;
  }

  function focusBroadcast(broadcast: CommonsBroadcastDto) {
    focusedEventId = broadcast.eventId;
    const el = document.getElementById(`commons-card-${broadcast.eventId}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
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

<CommonsEarlyAdopterCta />

<div class="live-square">
  <CommonsLiveSquareRail
    refreshKey={personalNonce}
    onBroadcast={openCommonsBroadcastModal}
    onChanged={() => {
      personalNonce += 1;
      onFeedChanged();
    }}
    activeTags={filterTags}
    onSelectTag={toggleTag}
  />

  <div class="live-main">
    <CommonsHereNowRow
      broadcasts={hereNow}
      {focusedEventId}
      onSelect={focusBroadcast}
    />

    <div
      class="live-filters"
      role="tablist"
      aria-label={$t('commons.liveSquare.filtersAria')}
    >
      {#each (['all', 'new_here', 'squads'] as const) as mode (mode)}
        <button
          type="button"
          role="tab"
          class="live-filter"
          class:active={liveFilter === mode}
          aria-selected={liveFilter === mode}
          onclick={() => (liveFilter = mode)}
        >
          {$t(`commons.liveSquare.filter.${mode}`)}
        </button>
      {/each}
    </div>

    {#if filterTags.length > 0 || filterCategoryId || filterRegionCode}
      <ul class="live-chips" role="list">
        {#if filterCategoryId && categoryChipLabel}
          <li>
            <button type="button" class="live-chip" onclick={clearCategory}>
              {categoryChipLabel}
              <span aria-hidden="true">×</span>
            </button>
          </li>
        {/if}
        {#each filterTags as tag (tag)}
          <li>
            <button
              type="button"
              class="live-chip"
              aria-label={$t('commons.topFilters.removeTagFilter', { values: { tag } })}
              onclick={() => removeFilterTag(tag)}
            >
              #{tag}
              <span aria-hidden="true">×</span>
            </button>
          </li>
        {/each}
        {#if filterRegionCode && regionChipLabel}
          <li>
            <button
              type="button"
              class="live-chip"
              aria-label={$t('commons.topFilters.removeRegionFilter', { values: { region: regionChipLabel } })}
              onclick={clearRegion}
            >
              {regionChipLabel}
              <span aria-hidden="true">×</span>
            </button>
          </li>
        {/if}
      </ul>
    {/if}

    {#if $commonsFeedError}
      <p class="commons-state commons-state-error" role="alert">{$commonsFeedError}</p>
    {:else if $commonsFeedSyncing && $commonsBroadcasts.length === 0}
      <p class="commons-state muted" role="status">{$t('commons.view.loading')}</p>
    {:else if filteredBroadcasts.length === 0}
      <p class="commons-state muted" role="status">
        {hasFilters ? $t('commons.view.noMatches') : $t('commons.liveSquare.listEmpty')}
      </p>
      {#if hasFilters}
        <p class="commons-state-hint muted">{$t('commons.liveSquare.narrowHint')}</p>
      {/if}
    {:else}
      <ul class="commons-results" role="feed" aria-busy={$commonsFeedSyncing}>
        {#each filteredBroadcasts as broadcast (broadcast.eventId)}
          <li
            id={`commons-card-${broadcast.eventId}`}
            class:focused-card={focusedEventId === broadcast.eventId}
          >
            <CommonsBroadcastCard {broadcast} />
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</div>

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

  .live-square {
    display: grid;
    grid-template-columns: minmax(200px, 260px) minmax(0, 1fr);
    gap: 20px;
    align-items: start;
    margin-top: 12px;
  }

  .live-main {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
  }

  .live-filters {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .live-filter {
    padding: 6px 12px;
    border: 1px solid var(--border-subtle);
    border-radius: 999px;
    background: transparent;
    color: var(--text-secondary);
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
  }

  .live-filter.active {
    border-color: var(--brand);
    color: var(--text-primary);
    background: var(--bg-elevated);
  }

  .live-chips {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .live-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border: 1px solid var(--border-subtle);
    border-radius: 999px;
    background: var(--bg-elevated);
    color: var(--text-secondary);
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
  }

  .commons-results {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 4px;
  }

  .focused-card {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
    border-radius: 8px;
  }

  .commons-state {
    margin: 12px 0 0;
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

  @media (max-width: 720px) {
    .live-square {
      grid-template-columns: 1fr;
    }
  }
</style>
