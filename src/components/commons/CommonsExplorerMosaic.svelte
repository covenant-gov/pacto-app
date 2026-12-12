<script lang="ts">
  import { t, locale } from 'svelte-i18n';
  import RefreshIconButton from '../ui/RefreshIconButton.svelte';
  import TopicChip from './TopicChip.svelte';
  import {
    pickFeaturedBroadcast,
    pickRecruitingSquadBroadcasts,
  } from '../../lib/commons/commons-featured';
  import { openCommonsArea } from '../../lib/commons/open-commons-area';
  import { commonsBroadcasts, commonsFeedSyncing } from '../../lib/commons/commons-prefetch';
  import { commonsPublicEvents } from '../../lib/commons/commons-events-prefetch';
  import { pickFirstPublicEvents, upcomingCommonsPublicEvents } from '../../lib/commons/commons-events-feed';
  import { commonsLists } from '../../lib/commons/commons-lists';
  import CommonsNewcomerPicker from './CommonsNewcomerPicker.svelte';
  import { currentUser } from '../../stores/auth-session';
  import { squads, squadsCatalogHydrated } from '../../stores/squads';
  import { dmChatsByNpub, dmChatsHydrated } from '../../stores/dm';
  import { hasEverBroadcast } from '../../lib/commons/first-broadcast';
  import {
    isNewcomerPickerDismissed,
    newcomerPickerRevision,
    shouldShowNewcomerPicker,
  } from '../../lib/commons/newcomer-gate';
  import { commonsBroadcastModalClosedNonce } from '../../stores/commons-ui';
  import { truncateCommonsMessage } from '../../lib/commons/message-preview';
  import {
    TOPIC_GROUPS,
    filterVisibleTopicGroups,
    getLocalizedTopicGroup,
  } from '../../lib/topics/topics';
  import {
    commonsHiddenRevision,
    getHiddenCommonsCategoryIds,
  } from '../../lib/commons/commons-hidden';
  import { commonsMyRegion } from '../../stores/commons-my-region';
  import { activeFollowedRegions } from '../../lib/commons/followed-regions';
  import { displayName } from '../../lib/commons/regions';

  interface Props {
    onRefresh?: () => void;
  }

  let { onRefresh = () => {} }: Props = $props();

  const hiddenCategoryIds = $derived.by(() => {
    $commonsHiddenRevision;
    return new Set(getHiddenCommonsCategoryIds());
  });
  const topicGroups = $derived(filterVisibleTopicGroups(TOPIC_GROUPS, hiddenCategoryIds));

  const followedRegions = $derived(activeFollowedRegions($commonsLists.followedRegions));
  const featured = $derived(
    pickFeaturedBroadcast($commonsBroadcasts, {
      followedTags: $commonsLists.followedTags,
      regionCode: $commonsMyRegion,
      followedRegionCodes: followedRegions.map((r) => r.code),
    })
  );
  const nowSecs = $derived(Math.floor(Date.now() / 1000));
  const recruiting = $derived(
    pickRecruitingSquadBroadcasts($commonsBroadcasts, 3, nowSecs, {
      followedTags: $commonsLists.followedTags,
      regionCode: $commonsMyRegion,
    })
  );
  const upcomingEvents = $derived(
    upcomingCommonsPublicEvents($commonsPublicEvents, 2, nowSecs, {
      followedTags: $commonsLists.followedTags,
    })
  );
  const firstEvents = $derived(
    pickFirstPublicEvents($commonsPublicEvents, { regionCode: $commonsMyRegion, nowSecs })
  );
  const newcomerPreview = $derived(
    [firstEvents.online, firstEvents.regional].filter((event) => event != null)
  );
  const showNewcomerPicker = $derived.by(() => {
    $newcomerPickerRevision;
    $commonsBroadcastModalClosedNonce;
    const npub = $currentUser?.npub ?? '';
    return shouldShowNewcomerPicker({
      squadCount: $squads.length,
      dmCount: Object.keys($dmChatsByNpub).length,
      everBroadcast: npub ? hasEverBroadcast(npub) : true,
      dismissed: isNewcomerPickerDismissed(),
      hydrated: $dmChatsHydrated && $squadsCatalogHydrated,
    });
  });
</script>

<header class="explorer-header">
  <div class="explorer-header-row">
    <h1 id="commons-feed-heading" class="explorer-title">{$t('commons.explorer.title')}</h1>
    <RefreshIconButton
      disabled={$commonsFeedSyncing}
      spinning={$commonsFeedSyncing}
      ariaLabel={$commonsFeedSyncing ? $t('commons.view.refreshSyncing') : $t('commons.view.refresh')}
      onclick={onRefresh}
    />
  </div>
</header>

<div class="explorer-chips" role="navigation" aria-label={$t('commons.explorer.topicsAria')}>
  {#each topicGroups as group (group.slug)}
    {@const localized = getLocalizedTopicGroup($t, group.slug)}
    <button
      type="button"
      class="explorer-chip"
      onclick={() => openCommonsArea('broadcasts', { categoryId: group.slug })}
    >
      <TopicChip slug={group.slug} label={localized?.title ?? group.slug} />
    </button>
  {/each}
</div>

{#if followedRegions.length > 0}
  <section class="explorer-following" aria-labelledby="commons-following-heading">
    <h2 id="commons-following-heading" class="explorer-following-title">
      {$t('commons.follow.explorerHeading')}
    </h2>
    <ul class="explorer-following-list" role="list">
      {#each followedRegions as row (row.code)}
        <li>
          <button
            type="button"
            class="explorer-following-chip"
            onclick={() => openCommonsArea('map', { regionCode: row.code })}
          >
            {displayName(row.code, $locale ?? 'en')}
          </button>
        </li>
      {/each}
    </ul>
  </section>
{/if}

{#if showNewcomerPicker}
  <CommonsNewcomerPicker />
{/if}

<div class="explorer-mosaic" role="navigation" aria-label={$t('commons.explorer.mosaicAria')}>
  <button
    type="button"
    class="explorer-tile explorer-tile-featured"
    onclick={() => openCommonsArea('broadcasts')}
  >
    <span class="explorer-tile-kicker">{$t('commons.explorer.featuredBroadcast')}</span>
    {#if featured}
      <span class="explorer-featured-title">
        {featured.subject === 'squad'
          ? (featured.squadName ?? $t('commons.card.squadDefault'))
          : $t('commons.card.user')}
      </span>
      <p class="explorer-featured-message">{truncateCommonsMessage(featured.message)}</p>
      <span class="explorer-cta">{$t('commons.explorer.browseBroadcasts')}</span>
    {:else}
      <p class="explorer-empty">{$t('commons.explorer.featuredEmpty')}</p>
      <span class="explorer-cta">{$t('commons.explorer.browseBroadcasts')}</span>
    {/if}
  </button>

  <button
    type="button"
    class="explorer-tile"
    onclick={() => openCommonsArea('events')}
  >
    <span class="explorer-tile-kicker">{$t('commons.areas.events')}</span>
    {#if upcomingEvents.length === 0}
      <p class="explorer-empty">{$t('commons.explorer.eventsEmpty')}</p>
    {:else}
      <ul class="explorer-recruiting-list" role="list">
        {#each upcomingEvents as event (event.eventId)}
          <li class="explorer-recruiting-item">
            <span class="explorer-recruiting-name">{event.title}</span>
          </li>
        {/each}
      </ul>
    {/if}
    <span class="explorer-cta">{$t('commons.explorer.openArea')}</span>
  </button>

  <button
    type="button"
    class="explorer-tile explorer-tile-map"
    onclick={() => openCommonsArea('map')}
  >
    <span class="explorer-tile-kicker">{$t('commons.areas.map')}</span>
    <div class="explorer-map-art" aria-hidden="true">
      <svg viewBox="0 0 120 72" class="explorer-map-svg">
        <ellipse cx="60" cy="36" rx="52" ry="28" fill="none" stroke="currentColor" stroke-width="2" />
        <path
          d="M18 40 C28 22 40 18 52 28 C60 36 70 20 84 28 C96 36 102 42 108 38"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
        />
        <circle cx="44" cy="34" r="3" fill="currentColor" opacity="0.55" />
        <circle cx="78" cy="30" r="2.5" fill="currentColor" opacity="0.45" />
      </svg>
    </div>
    <p class="explorer-empty">{$t('commons.explorer.mapEmpty')}</p>
  </button>

  <button
    type="button"
    class="explorer-tile"
    onclick={() => openCommonsArea('newcomers')}
  >
    <span class="explorer-tile-kicker">{$t('commons.areas.newcomers')}</span>
    {#if newcomerPreview.length === 0}
      <p class="explorer-empty">{$t('commons.explorer.newcomersBody')}</p>
    {:else}
      <ul class="explorer-recruiting-list" role="list">
        {#each newcomerPreview as event (event.eventId)}
          <li class="explorer-recruiting-item">
            <span class="explorer-recruiting-name">{event.title}</span>
          </li>
        {/each}
      </ul>
    {/if}
    <span class="explorer-cta">{$t('commons.explorer.openArea')}</span>
  </button>

  <button
    type="button"
    class="explorer-tile explorer-tile-recruiting"
    onclick={() =>
      openCommonsArea('broadcasts', {
        subjectFilter: 'squads',
      })}
  >
    <span class="explorer-tile-kicker">{$t('commons.explorer.recruiting')}</span>
    {#if recruiting.length === 0}
      <p class="explorer-empty">{$t('commons.explorer.recruitingEmpty')}</p>
      <span class="explorer-cta">{$t('commons.explorer.browseSquads')}</span>
    {:else}
      <ul class="explorer-recruiting-list" role="list">
        {#each recruiting as broadcast (broadcast.eventId)}
          <li class="explorer-recruiting-item">
            <span class="explorer-recruiting-name">{broadcast.squadName ?? broadcast.message}</span>
          </li>
        {/each}
      </ul>
    {/if}
  </button>
</div>

<style>
  .explorer-header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .explorer-title {
    margin: 0;
    font-size: 1.75rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: var(--text-primary);
  }

  .explorer-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .explorer-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px 4px 4px;
    border-radius: 999px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    color: var(--text-secondary);
    font-size: 0.8125rem;
    cursor: pointer;
  }

  .explorer-chip:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .explorer-chip:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .explorer-following {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .explorer-following-title {
    margin: 0;
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .explorer-following-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .explorer-following-chip {
    padding: 6px 12px;
    border-radius: 999px;
    border: 1px solid var(--brand-line, var(--brand));
    background: var(--brand-soft);
    color: var(--text-primary);
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
  }

  .explorer-following-chip:hover {
    background: var(--bg-hover);
  }

  .explorer-following-chip:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .explorer-mosaic {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 8px;
  }

  .explorer-tile {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
    min-height: 160px;
    padding: 14px;
    border: 1px solid var(--border-subtle);
    border-radius: 12px;
    background: var(--bg-elevated);
    color: var(--text-primary);
    text-align: left;
    cursor: pointer;
  }

  .explorer-tile:hover {
    background: var(--bg-hover);
  }

  .explorer-tile:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .explorer-tile-featured {
    grid-column: 1 / -1;
    min-height: 220px;
  }

  @media (min-width: 720px) {
    .explorer-tile-featured {
      grid-column: span 2;
    }
  }

  .explorer-tile-kicker {
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-secondary);
  }

  .explorer-empty {
    margin: 0;
    flex: 1;
    font-size: 0.875rem;
    line-height: 1.45;
    color: var(--text-muted);
  }

  .explorer-cta {
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--brand);
  }

  .explorer-featured-title {
    font-size: 1.125rem;
    font-weight: 700;
    color: var(--text-primary);
  }

  .explorer-featured-message {
    margin: 0;
    flex: 1;
    font-size: 0.9375rem;
    line-height: 1.45;
    color: var(--text-secondary);
  }

  .explorer-map-art {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 72px;
    color: var(--text-muted);
  }

  .explorer-map-svg {
    width: 100%;
    max-width: 160px;
    height: auto;
  }

  .explorer-recruiting-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .explorer-recruiting-item {
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--bg-panel, var(--bg-base));
    border: 1px solid var(--border-subtle);
  }

  .explorer-recruiting-name {
    display: block;
    font-size: 0.875rem;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
