<script lang="ts">
  import { t, locale } from 'svelte-i18n';
  import { get } from 'svelte/store';
  import RefreshIconButton from '../ui/RefreshIconButton.svelte';
  import {
    commonsPublicEvents,
    commonsEventsSyncing,
    refreshCommonsPublicEvents,
  } from '../../lib/commons/commons-events-prefetch';
  import { pickFirstPublicEvents } from '../../lib/commons/commons-events-feed';
  import { commonsMyRegion } from '../../stores/commons-my-region';
  import { formatEventStart, formatEventZoneStart } from '../../lib/squad/squad-event-display';
  import { eventTimeFormat } from '../../stores/event-time-format';
  import { type CommonsPublicEventDto } from '../../lib/api/commons-events';
  import { submitPublicEventRsvp, type PublicEventRsvpStatus } from '../../lib/commons/public-event-rsvp';
  import { openCommonsArea } from '../../lib/commons/open-commons-area';
  import { showToast } from '../../stores/toast';
  import { getInvokeErrorMessage } from '../../lib/utils/tauri-errors';

  interface Props {
    onRefresh?: () => void;
  }

  let { onRefresh = () => {} }: Props = $props();

  let rsvpBusyId: string | null = $state(null);
  const timeOpts = $derived({ locale: $locale ?? undefined, clockFormat: $eventTimeFormat });

  const first = $derived(
    pickFirstPublicEvents($commonsPublicEvents, { regionCode: $commonsMyRegion })
  );
  const cards = $derived(
    [
      first.online ? { key: 'online' as const, event: first.online } : null,
      first.regional ? { key: 'nearby' as const, event: first.regional } : null,
    ].filter((row): row is { key: 'online' | 'nearby'; event: CommonsPublicEventDto } => row != null)
  );

  function shape(event: CommonsPublicEventDto) {
    return {
      startUnix: event.startUnix,
      endUnix: event.endUnix,
      startDate: event.startDate,
      endDate: event.endDate,
      startTzid: event.startTzid,
      kind: event.kind,
    };
  }

  async function rsvp(event: CommonsPublicEventDto, status: PublicEventRsvpStatus) {
    if (rsvpBusyId) return;
    rsvpBusyId = event.eventId;
    const tFn = get(t);
    try {
      await submitPublicEventRsvp(event, status);
      showToast(tFn('commons.events.rsvpSaved'));
      await refreshCommonsPublicEvents({ silent: true });
    } catch (e) {
      showToast(getInvokeErrorMessage(e, tFn('commons.errors.rsvpFailed')));
    } finally {
      rsvpBusyId = null;
    }
  }
</script>

<header class="newcomers-header">
  <div class="newcomers-header-row">
    <h1 id="commons-feed-heading" class="newcomers-title">{$t('commons.areas.newcomers')}</h1>
    <RefreshIconButton
      disabled={$commonsEventsSyncing}
      spinning={$commonsEventsSyncing}
      ariaLabel={$commonsEventsSyncing ? $t('commons.events.refreshSyncing') : $t('commons.events.refresh')}
      onclick={() => {
        void refreshCommonsPublicEvents();
        onRefresh();
      }}
    />
  </div>
</header>

{#if cards.length === 0}
  <p class="newcomers-empty" role="status">{$t('commons.newcomer.empty')}</p>
{:else}
  <ul class="newcomers-list" role="list">
    {#each cards as card (card.event.eventId)}
      {@const event = card.event}
      <li class="newcomers-card">
        <span class="newcomers-kicker">
          {$t(card.key === 'online' ? 'commons.newcomer.firstOnline' : 'commons.newcomer.firstNearby')}
        </span>
        <h2 class="newcomers-card-title">{event.title}</h2>
        <p class="newcomers-when">
          {formatEventStart(shape(event), timeOpts)}
          {#if formatEventZoneStart(shape(event), timeOpts)}
            <span class="muted">· {formatEventZoneStart(shape(event), timeOpts)} ({event.startTzid})</span>
          {/if}
        </p>
        <div class="newcomers-rsvp">
          <button
            type="button"
            class="newcomers-rsvp-btn"
            class:active={event.myRsvp === 'accepted'}
            disabled={rsvpBusyId === event.eventId}
            onclick={() => rsvp(event, 'accepted')}
          >
            {$t('commons.events.rsvpAccept')}
          </button>
          <button
            type="button"
            class="newcomers-rsvp-btn"
            class:active={event.myRsvp === 'tentative'}
            disabled={rsvpBusyId === event.eventId}
            onclick={() => rsvp(event, 'tentative')}
          >
            {$t('commons.events.rsvpTentative')}
          </button>
          <button
            type="button"
            class="newcomers-rsvp-btn"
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
{/if}

<button
  type="button"
  class="newcomers-new-here"
  onclick={() => openCommonsArea('broadcasts', { audienceFilter: 'new_user', subjectFilter: 'users' })}
>
  {$t('commons.newcomer.newHere')}
</button>

<style>
  .newcomers-header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .newcomers-title {
    margin: 0;
    font-size: 1.75rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: var(--text-primary);
  }

  .newcomers-empty {
    margin: 24px 0 0;
    text-align: center;
    font-size: 0.9375rem;
    color: var(--text-muted);
  }

  .newcomers-list {
    list-style: none;
    margin: 16px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .newcomers-card {
    padding: 14px 16px;
    border: 1px solid var(--border-subtle);
    border-radius: 12px;
    background: var(--bg-elevated);
  }

  .newcomers-kicker {
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .newcomers-card-title {
    margin: 6px 0 0;
    font-size: 1rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .newcomers-when {
    margin: 6px 0 0;
    font-size: 0.8125rem;
    color: var(--text-secondary);
  }

  .newcomers-rsvp {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
  }

  .newcomers-rsvp-btn,
  .newcomers-new-here {
    padding: 6px 10px;
    border-radius: 8px;
    border: 1px solid var(--border-subtle);
    background: transparent;
    color: var(--text-secondary);
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
  }

  .newcomers-rsvp-btn.active {
    border-color: var(--brand);
    color: var(--text-primary);
  }

  .newcomers-rsvp-btn:hover:not(:disabled),
  .newcomers-new-here:hover {
    background: var(--bg-hover);
  }

  .newcomers-new-here {
    align-self: flex-start;
    margin-top: 16px;
  }

  .newcomers-rsvp-btn:focus-visible,
  .newcomers-new-here:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .muted {
    color: var(--text-muted);
  }
</style>
