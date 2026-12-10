<script lang="ts">
  import { onMount } from 'svelte';
  import { t, locale } from 'svelte-i18n';
  import RefreshIconButton from '../ui/RefreshIconButton.svelte';
  import {
    commonsPublicEvents,
    commonsEventsError,
    commonsEventsSyncing,
    refreshCommonsPublicEvents,
  } from '../../lib/commons/commons-events-prefetch';
  import {
    filterCommonsPublicEvents,
    groupCommonsPublicEventsByDate,
    placeLabelKey,
    type CommonsEventsPlaceFilter,
  } from '../../lib/commons/commons-events-feed';
  import { commonsMyRegion } from '../../stores/commons-my-region';
  import { displayName } from '../../lib/commons/regions';
  import { viewerTimeZone } from '../../lib/squad/squad-event-display';
  import { formatEventStart, formatEventZoneStart } from '../../lib/squad/squad-event-display';
  import { eventTimeFormat } from '../../stores/event-time-format';
  import {
    publishCommonsPublicEventRsvp,
    recordCommonsPublicEventRsvp,
    type CommonsPublicEventDto,
  } from '../../lib/api/commons-events';
  import { showToast } from '../../stores/toast';
  import { getInvokeErrorMessage } from '../../lib/utils/tauri-errors';
  import { get } from 'svelte/store';
  import { openCommonsArea } from '../../lib/commons/open-commons-area';
  import { sendDmMessage } from '../../lib/api/nostr';

  interface Props {
    onRefresh?: () => void;
  }

  let { onRefresh = () => {} }: Props = $props();

  let placeFilter: CommonsEventsPlaceFilter = $state('all');
  let useMyRegion = $state(true);
  let rsvpBusyId: string | null = $state(null);

  const viewerZone = viewerTimeZone();
  const timeOpts = $derived({ locale: $locale ?? undefined, clockFormat: $eventTimeFormat });

  const filtered = $derived(
    filterCommonsPublicEvents($commonsPublicEvents, {
      placeFilter,
      regionCode: useMyRegion ? $commonsMyRegion : null,
    })
  );
  const groups = $derived(groupCommonsPublicEventsByDate(filtered, viewerZone));

  onMount(() => {
    void refreshCommonsPublicEvents({ silent: $commonsPublicEvents.length > 0 });
  });

  async function handleRefresh() {
    await refreshCommonsPublicEvents();
    onRefresh();
  }

  function asSquadEventShape(event: CommonsPublicEventDto) {
    return {
      startUnix: event.startUnix,
      endUnix: event.endUnix,
      startDate: event.startDate,
      endDate: event.endDate,
      startTzid: event.startTzid,
      kind: event.kind,
    };
  }

  async function rsvp(event: CommonsPublicEventDto, status: 'accepted' | 'declined' | 'tentative') {
    if (rsvpBusyId) return;
    rsvpBusyId = event.eventId;
    const tFn = get(t);
    try {
      await publishCommonsPublicEventRsvp({
        eventId: event.eventId,
        dTag: event.dTag,
        authorPubkeyHex: event.authorPubkey,
        kind: event.kind,
        status,
      });
      await recordCommonsPublicEventRsvp(event.eventId, status);
      if (status === 'accepted' && event.place === 'offline') {
        const content = JSON.stringify({
          schema: 'pacto.squad.join_inbox_dm.v1',
          type: 'public_event_rsvp',
          requestId: crypto.randomUUID(),
          squadId: event.squadId,
          squadName: event.squadName ?? event.squadId,
          broadcastEventId: event.eventId,
          publicEventD: event.dTag,
          mlsEventId: event.mlsEventId,
        });
        try {
          await sendDmMessage(event.authorNpub, content);
        } catch {
          // RSVP on relays still counts; inbox DM is best-effort for approval queue.
        }
      }
      showToast(tFn('commons.events.rsvpSaved'));
      await refreshCommonsPublicEvents({ silent: true });
    } catch (e) {
      showToast(getInvokeErrorMessage(e, tFn('commons.errors.rsvpFailed')));
    } finally {
      rsvpBusyId = null;
    }
  }
</script>

<header class="events-header">
  <div class="events-header-row">
    <h1 id="commons-feed-heading" class="events-title">{$t('commons.areas.events')}</h1>
    <RefreshIconButton
      disabled={$commonsEventsSyncing}
      spinning={$commonsEventsSyncing}
      ariaLabel={$commonsEventsSyncing ? $t('commons.events.refreshSyncing') : $t('commons.events.refresh')}
      onclick={handleRefresh}
    />
  </div>
</header>

<div class="events-filters" role="tablist" aria-label={$t('commons.events.filtersAria')}>
  {#each (['all', 'irl', 'online'] as const) as mode (mode)}
    <button
      type="button"
      role="tab"
      class="events-filter"
      class:active={placeFilter === mode}
      aria-selected={placeFilter === mode}
      onclick={() => (placeFilter = mode)}
    >
      {$t(`commons.events.filter.${mode}`)}
    </button>
  {/each}
</div>

{#if $commonsMyRegion}
  <label class="events-region-toggle">
    <input type="checkbox" bind:checked={useMyRegion} />
    {$t('commons.events.nearMyRegion', {
      values: { region: displayName($commonsMyRegion, $locale ?? 'en') },
    })}
  </label>
{/if}

{#if $commonsEventsError}
  <p class="events-state error" role="alert">{$commonsEventsError}</p>
{:else if $commonsEventsSyncing && $commonsPublicEvents.length === 0}
  <p class="events-state muted" role="status">{$t('commons.events.loading')}</p>
{:else if groups.length === 0}
  <p class="events-state muted" role="status">{$t('commons.events.empty')}</p>
{:else}
  {#each groups as group (group.dateKey)}
    <section class="events-day" aria-labelledby={`events-day-${group.dateKey}`}>
      <h2 id={`events-day-${group.dateKey}`} class="events-day-title">{group.dateKey}</h2>
      <ul class="events-list" role="list">
        {#each group.events as event (event.eventId)}
          {@const shape = asSquadEventShape(event)}
          <li class="events-card">
            <div class="events-card-head">
              <h3 class="events-card-title">{event.title}</h3>
              <span class="events-place">{$t(placeLabelKey(event.place))}</span>
            </div>
            <p class="events-when">
              {formatEventStart(shape, timeOpts)}
              {#if formatEventZoneStart(shape, timeOpts)}
                <span class="muted">· {formatEventZoneStart(shape, timeOpts)}</span>
              {/if}
            </p>
            {#if event.summary}
              <p class="events-summary">{event.summary}</p>
            {/if}
            <div class="events-host">
              <span class="events-host-name">{event.squadName ?? $t('commons.card.squadDefault')}</span>
              <button
                type="button"
                class="events-host-btn"
                onclick={() => openCommonsArea('broadcasts', { subjectFilter: 'squads' })}
              >
                {$t('commons.events.hostSquad')}
              </button>
            </div>
            <p class="events-rsvp-counts muted">
              {$t('commons.events.rsvpCounts', {
                values: {
                  accepted: event.rsvpAccepted,
                  tentative: event.rsvpTentative,
                },
              })}
            </p>
            <div class="events-rsvp-actions">
              <button
                type="button"
                class="events-rsvp-btn"
                class:active={event.myRsvp === 'accepted'}
                disabled={rsvpBusyId === event.eventId}
                onclick={() => rsvp(event, 'accepted')}
              >
                {$t('commons.events.rsvpAccept')}
              </button>
              <button
                type="button"
                class="events-rsvp-btn"
                class:active={event.myRsvp === 'tentative'}
                disabled={rsvpBusyId === event.eventId}
                onclick={() => rsvp(event, 'tentative')}
              >
                {$t('commons.events.rsvpTentative')}
              </button>
              <button
                type="button"
                class="events-rsvp-btn"
                class:active={event.myRsvp === 'declined'}
                disabled={rsvpBusyId === event.eventId}
                onclick={() => rsvp(event, 'declined')}
              >
                {$t('commons.events.rsvpDecline')}
              </button>
            </div>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
{/if}

<style>
  .events-header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .events-title {
    margin: 0;
    font-size: 1.75rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: var(--text-primary);
  }

  .events-filters {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .events-filter {
    padding: 6px 12px;
    border: 1px solid var(--border-subtle);
    border-radius: 999px;
    background: transparent;
    color: var(--text-secondary);
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
  }

  .events-filter.active {
    border-color: var(--brand);
    color: var(--text-primary);
    background: var(--bg-elevated);
  }

  .events-region-toggle {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 0.8125rem;
    color: var(--text-secondary);
  }

  .events-day-title {
    margin: 16px 0 8px;
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .events-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
  }

  .events-card {
    border: 1px solid var(--border-subtle);
    border-radius: 10px;
    background: var(--bg-elevated);
    padding: 14px 16px;
  }

  .events-card-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
  }

  .events-card-title {
    margin: 0;
    font-size: 1rem;
    color: var(--text-primary);
  }

  .events-place {
    font-size: 0.6875rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .events-when,
  .events-summary,
  .events-rsvp-counts {
    margin: 6px 0 0;
    font-size: 0.8125rem;
    color: var(--text-secondary);
  }

  .events-host {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: 10px;
  }

  .events-host-name {
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .events-host-btn,
  .events-rsvp-btn {
    padding: 6px 10px;
    border-radius: 8px;
    border: 1px solid var(--border-subtle);
    background: transparent;
    color: var(--text-secondary);
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
  }

  .events-rsvp-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
  }

  .events-rsvp-btn.active {
    border-color: var(--brand);
    color: var(--text-primary);
  }

  .events-state {
    margin: 24px 0 0;
    text-align: center;
    font-size: 0.9375rem;
  }

  .events-state.error {
    color: var(--danger, #e55);
  }

  .muted {
    color: var(--text-muted);
  }
</style>
