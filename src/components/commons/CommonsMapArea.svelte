<script lang="ts">
  import { t, locale } from 'svelte-i18n';
  import RefreshIconButton from '../ui/RefreshIconButton.svelte';
  import CommonsBroadcastCard from './CommonsBroadcastCard.svelte';
  import CommonsWorldMap from './map/CommonsWorldMap.svelte';
  import CommonsMapRegionList from './map/CommonsMapRegionList.svelte';
  import CommonsFollowRegion from './map/CommonsFollowRegion.svelte';
  import {
    commonsBroadcasts,
    commonsFeedError,
    commonsFeedSyncing,
    mergeCommonsBroadcastsByRegion,
  } from '../../lib/commons/commons-prefetch';
  import {
    commonsAreaFilterRequest,
    commonsBroadcastModalClosedNonce,
    commonsUserHasActiveBroadcast,
    openCommonsBroadcastModal,
  } from '../../stores/commons-ui';
  import {
    aggregateRegionCounts,
    circlesForFocus,
    zoomPath,
  } from '../../lib/commons/map/region-counts';
  import { displayName, regionMatchesFilter, resolveRegion } from '../../lib/commons/regions';
  import { openCommonsArea } from '../../lib/commons/open-commons-area';
  import { squads } from '../../stores/squads';

  interface Props {
    onRefresh?: () => void;
    onFeedChanged?: () => void;
  }

  let { onRefresh = () => {}, onFeedChanged = () => {} }: Props = $props();

  let focusCode: string | null = $state(null);
  let regionFetchBusy = $state(false);
  let lastModalClosedNonce = 0;

  const counts = $derived(aggregateRegionCounts($commonsBroadcasts, $squads));
  const circles = $derived(circlesForFocus(counts, focusCode));
  const crumbs = $derived(zoomPath(focusCode));
  const focusLabel = $derived(
    focusCode && resolveRegion(focusCode)
      ? displayName(focusCode, $locale ?? 'en')
      : null
  );
  const showEmptyWorld = $derived(
    focusCode == null &&
      circles.length === 0 &&
      !$commonsFeedError &&
      !($commonsFeedSyncing && $commonsBroadcasts.length === 0)
  );

  const regionBroadcasts = $derived.by(() => {
    if (!focusCode) return [];
    return $commonsBroadcasts.filter((b) => regionMatchesFilter(b.regionCode, focusCode!));
  });

  const regionSquads = $derived.by(() => {
    if (!focusCode) return [];
    return $squads.filter(
      (s) =>
        s.visibility === 'public' &&
        s.regionCode &&
        regionMatchesFilter(s.regionCode, focusCode!)
    );
  });

  $effect(() => {
    const req = $commonsAreaFilterRequest;
    if (!req?.regionCode) return;
    const live = resolveRegion(req.regionCode);
    if (live) focusCode = live.code;
    commonsAreaFilterRequest.set(null);
  });

  $effect(() => {
    if ($commonsBroadcastModalClosedNonce !== lastModalClosedNonce) {
      lastModalClosedNonce = $commonsBroadcastModalClosedNonce;
      onFeedChanged();
    }
  });

  $effect(() => {
    const code = focusCode;
    if (!code) return;
    regionFetchBusy = true;
    void mergeCommonsBroadcastsByRegion(code).finally(() => {
      if (focusCode === code) regionFetchBusy = false;
    });
  });

  function selectRegion(code: string) {
    focusCode = code;
  }

  function goWorld() {
    focusCode = null;
  }

  function goCrumb(code: string) {
    focusCode = code;
  }

  function goUp() {
    if (!focusCode) return;
    const path = zoomPath(focusCode);
    if (path.length <= 1) {
      focusCode = null;
      return;
    }
    focusCode = path[path.length - 2]?.code ?? null;
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && focusCode) {
      event.preventDefault();
      goUp();
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

<header class="map-header">
  <div class="map-header-row">
    <h1 id="commons-feed-heading" class="map-title">{$t('commons.areas.map')}</h1>
    <RefreshIconButton
      disabled={$commonsFeedSyncing}
      spinning={$commonsFeedSyncing}
      ariaLabel={$commonsFeedSyncing ? $t('commons.view.refreshSyncing') : $t('commons.view.refresh')}
      onclick={onRefresh}
    />
  </div>

  <nav class="map-crumbs" aria-label={$t('commons.map.breadcrumbAria')}>
    <ol class="map-crumbs-list">
      <li>
        <button
          type="button"
          class="map-crumb"
          class:current={focusCode == null}
          aria-current={focusCode == null ? 'page' : undefined}
          onclick={goWorld}
        >
          {$t('commons.map.world')}
        </button>
      </li>
      {#each crumbs as crumb, i (crumb.code)}
        <li class="map-crumb-sep" aria-hidden="true">/</li>
        <li>
          <button
            type="button"
            class="map-crumb"
            class:current={i === crumbs.length - 1}
            aria-current={i === crumbs.length - 1 ? 'page' : undefined}
            onclick={() => goCrumb(crumb.code)}
          >
            {displayName(crumb.code, $locale ?? 'en')}
          </button>
        </li>
      {/each}
    </ol>
  </nav>
</header>

{#if $commonsFeedError}
  <p class="map-state map-state-error" role="alert">{$commonsFeedError}</p>
{:else if $commonsFeedSyncing && $commonsBroadcasts.length === 0}
  <p class="map-state" role="status">{$t('commons.view.loading')}</p>
{/if}

<div class="map-layout" class:zoomed={focusCode != null}>
  <div class="map-canvas">
    <CommonsWorldMap {focusCode} {circles} onSelect={selectRegion} />
    {#if showEmptyWorld}
      <div class="map-empty">
        <p class="map-empty-title" role="status">{$t('commons.map.emptyTitle')}</p>
        <p class="map-empty-body">{$t('commons.map.emptyBody')}</p>
        <button
          type="button"
          class="btn-primary map-empty-cta"
          onclick={() => openCommonsBroadcastModal({ edit: $commonsUserHasActiveBroadcast })}
        >
          {$t(
            $commonsUserHasActiveBroadcast ? 'commons.map.emptyCtaEdit' : 'commons.map.emptyCta'
          )}
        </button>
      </div>
    {/if}
  </div>

  {#if !showEmptyWorld}
  <aside class="map-side" aria-label={$t('commons.map.sideAria')}>
    {#if focusCode}
      <CommonsFollowRegion code={focusCode} />
    {/if}
    <CommonsMapRegionList {circles} {focusCode} onSelect={selectRegion} />

    {#if focusCode}
      <section class="map-side-section" aria-labelledby="commons-map-broadcasts-heading">
        <div class="map-side-heading-row">
          <h2 id="commons-map-broadcasts-heading" class="map-side-heading">
            {$t('commons.map.broadcastsHeading', {
              values: { region: focusLabel ?? focusCode },
            })}
          </h2>
          <button
            type="button"
            class="map-side-link"
            onclick={() => openCommonsArea('broadcasts', { regionCode: focusCode })}
          >
            {$t('commons.map.seeAllBroadcasts')}
          </button>
        </div>

        {#if regionFetchBusy && regionBroadcasts.length === 0}
          <p class="map-state" role="status">{$t('commons.view.loading')}</p>
        {:else if regionBroadcasts.length === 0}
          <p class="map-state" role="status">{$t('commons.map.broadcastsEmpty')}</p>
        {:else}
          <div class="map-broadcasts" role="feed">
            {#each regionBroadcasts as broadcast (broadcast.eventId)}
              <CommonsBroadcastCard {broadcast} />
            {/each}
          </div>
        {/if}
      </section>

      <section class="map-side-section" aria-labelledby="commons-map-squads-heading">
        <h2 id="commons-map-squads-heading" class="map-side-heading">
          {$t('commons.map.squadsHeading')}
        </h2>
        {#if regionSquads.length === 0}
          <p class="map-state" role="status">{$t('commons.map.squadsEmpty')}</p>
        {:else}
          <ul class="map-squad-list" role="list">
            {#each regionSquads as squad (squad.id)}
              <li class="map-squad-row">
                <span class="map-squad-name">{squad.name}</span>
                {#if squad.regionCode}
                  <span class="map-squad-region">
                    {displayName(squad.regionCode, $locale ?? 'en')}
                  </span>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {/if}
  </aside>
  {/if}
</div>

<style>
  .map-header {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .map-header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .map-title {
    margin: 0;
    font-size: 1.75rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: var(--text-primary);
  }

  .map-crumbs-list {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .map-crumb {
    border: none;
    background: transparent;
    color: var(--text-secondary);
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
    padding: 2px 4px;
    border-radius: 4px;
  }

  .map-crumb.current {
    color: var(--text-primary);
  }

  .map-crumb:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }

  .map-crumb:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .map-crumb-sep {
    color: var(--text-muted);
    font-size: 0.8125rem;
  }

  .map-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    min-height: 0;
    flex: 1;
  }

  .map-layout.zoomed {
    grid-template-columns: minmax(0, 1.4fr) minmax(260px, 0.9fr);
  }

  @media (max-width: 900px) {
    .map-layout.zoomed {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .map-canvas {
    position: relative;
    min-height: 320px;
    height: clamp(320px, 52vh, 560px);
    border-radius: 12px;
    overflow: hidden;
  }

  .map-empty {
    position: absolute;
    inset: 0;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 24px;
    text-align: center;
    pointer-events: none;
    background: color-mix(in srgb, var(--bg-page) 55%, transparent);
  }

  .map-empty-title {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
    color: var(--text-primary);
  }

  .map-empty-body {
    margin: 0;
    max-width: 28rem;
    font-size: 0.875rem;
    color: var(--text-secondary);
  }

  .map-empty-cta {
    pointer-events: auto;
  }

  .map-empty-cta:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .map-side {
    display: flex;
    flex-direction: column;
    gap: 20px;
    min-width: 0;
  }

  .map-side-section {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }

  .map-side-heading-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }

  .map-side-heading {
    margin: 0;
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .map-side-link {
    border: none;
    background: transparent;
    color: var(--brand);
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
    padding: 0;
  }

  .map-side-link:hover {
    text-decoration: underline;
  }

  .map-side-link:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .map-broadcasts {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .map-squad-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .map-squad-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--bg-elevated);
    border: 1px solid var(--border-subtle);
  }

  .map-squad-name {
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--text-primary);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .map-squad-region {
    flex-shrink: 0;
    font-size: 0.75rem;
    color: var(--text-muted);
  }

  .map-state {
    margin: 0;
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .map-state-error {
    color: var(--danger, var(--text-primary));
  }
</style>
