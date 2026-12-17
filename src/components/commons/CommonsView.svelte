<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { t } from 'svelte-i18n';
  import CommonsBroadcastsArea from './CommonsBroadcastsArea.svelte';
  import CommonsComingSoonArea from './CommonsComingSoonArea.svelte';
  import CommonsEventsArea from './CommonsEventsArea.svelte';
  import CommonsNewcomersArea from './CommonsNewcomersArea.svelte';
  import CommonsExplorerMosaic from './CommonsExplorerMosaic.svelte';
  import CommonsMapArea from './CommonsMapArea.svelte';
  import type { CommonsBroadcastDto } from '../../lib/commons/types';
  import { COMMONS_FEED_REFRESH_MS } from '../../lib/commons/commons-feed';
  import {
    commonsBroadcasts,
    getLastCommonsLiveChangeAt,
    refreshCommonsBroadcasts,
  } from '../../lib/commons/commons-prefetch';
  import {
    getLastCommonsEventsLiveChangeAt,
    refreshCommonsPublicEvents,
  } from '../../lib/commons/commons-events-prefetch';
  import { activeTopNavTab } from '../../stores/navigation';
  import { commonsArea } from '../../stores/commons-ui';
  import { profiles, loadProfile } from '../../stores/profiles';
  import { profileNeedsRelayHydration } from '../../lib/utils/profile';
  import { get } from 'svelte/store';

  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let wasCommonsActive = false;

  let scrollEl: HTMLDivElement | undefined;
  let showNewBroadcastsPill = $state(false);

  async function loadFeed(options: { silent?: boolean } = {}) {
    await Promise.all([
      refreshCommonsBroadcasts(options),
      refreshCommonsPublicEvents(options),
    ]);
  }

  function prefetchAuthorProfiles(list: CommonsBroadcastDto[]) {
    const cached = get(profiles);
    const pending = new Set<string>();
    for (const b of list) {
      if (
        b.subject === 'user' &&
        b.authorNpub &&
        profileNeedsRelayHydration(cached[b.authorNpub])
      ) {
        pending.add(b.authorNpub);
      }
    }
    for (const npub of pending) {
      void loadProfile(npub).catch(() => {});
    }
  }

  $effect(() => {
    prefetchAuthorProfiles($commonsBroadcasts);
  });

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function startPolling() {
    stopPolling();
    pollTimer = setInterval(() => {
      const last = Math.max(getLastCommonsLiveChangeAt(), getLastCommonsEventsLiveChangeAt());
      if (Date.now() - last < COMMONS_FEED_REFRESH_MS) return;
      void loadFeed({ silent: true });
    }, COMMONS_FEED_REFRESH_MS);
  }

  async function adjustScrollAfterUpdate(prevScrollTop: number, prevScrollHeight: number) {
    await tick();
    if (!scrollEl || prevScrollTop <= 80) return;
    const grew = scrollEl.scrollHeight - prevScrollHeight;
    if (grew > 0) {
      scrollEl.scrollTop = prevScrollTop + grew;
      showNewBroadcastsPill = true;
    }
  }

  $effect.pre(() => {
    $commonsBroadcasts;
    if (!scrollEl) return;
    void adjustScrollAfterUpdate(scrollEl.scrollTop, scrollEl.scrollHeight);
  });

  function handleScroll() {
    if (scrollEl && scrollEl.scrollTop <= 80) {
      showNewBroadcastsPill = false;
    }
  }

  $effect(() => {
    scrollEl?.addEventListener('scroll', handleScroll);
  });

  function dismissNewBroadcastsPill() {
    showNewBroadcastsPill = false;
    scrollEl?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  $effect(() => {
    const commonsActive = $activeTopNavTab === 'commons';
    if (commonsActive && !wasCommonsActive) {
      void loadFeed({ silent: get(commonsBroadcasts).length > 0 });
      startPolling();
    } else if (!commonsActive && wasCommonsActive) {
      stopPolling();
    }
    wasCommonsActive = commonsActive;
  });

  onDestroy(() => {
    stopPolling();
    scrollEl?.removeEventListener('scroll', handleScroll);
  });
</script>

<section class="commons-area" aria-labelledby="commons-feed-heading">
  {#if showNewBroadcastsPill && $commonsArea === 'broadcasts'}
    <button
      type="button"
      class="commons-new-pill"
      aria-label={$t('commons.view.newBroadcastsAria')}
      onclick={dismissNewBroadcastsPill}
    >
      {$t('commons.view.newBroadcasts')}
    </button>
  {/if}
  <div class="commons-scroll" bind:this={scrollEl}>
    {#if $commonsArea === 'explorer'}
      <CommonsExplorerMosaic onRefresh={() => loadFeed()} />
    {:else if $commonsArea === 'broadcasts'}
      <CommonsBroadcastsArea
        onRefresh={() => loadFeed()}
        onFeedChanged={() => loadFeed({ silent: true })}
      />
    {:else if $commonsArea === 'events'}
      <CommonsEventsArea onRefresh={() => loadFeed()} />
    {:else if $commonsArea === 'map'}
      <CommonsMapArea
        onRefresh={() => loadFeed()}
        onFeedChanged={() => loadFeed({ silent: true })}
      />
    {:else if $commonsArea === 'newcomers'}
      <CommonsNewcomersArea onRefresh={() => loadFeed()} />
    {:else}
      <CommonsComingSoonArea area={$commonsArea} />
    {/if}
  </div>
</section>

<style>
  .commons-area {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: var(--bg-base, var(--bg-primary));
  }

  .commons-new-pill {
    position: absolute;
    top: 12px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 5;
    padding: 6px 16px;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
  }

  .commons-new-pill:hover,
  .commons-new-pill:focus-visible {
    background: var(--brand);
    color: var(--on-brand);
  }

  .commons-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 24px 32px 40px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
</style>
