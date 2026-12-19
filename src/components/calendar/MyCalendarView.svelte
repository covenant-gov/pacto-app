<script lang="ts">
  import { t, locale } from 'svelte-i18n';
  import RefreshIconButton from '../ui/RefreshIconButton.svelte';
  import {
    listMyCalendarEvents,
    exportSquadEventsIcs,
    type SquadEventDto,
  } from '../../lib/api/squad-events';
  import { squads } from '../../stores/squads';
  import { squadEventReplicaNonceByParentId } from '../../stores/events-hub-alerts';
  import { eventTimeFormat } from '../../stores/event-time-format';
  import { focusSquadEvent } from '../../stores/events-navigation';
  import { showToast } from '../../stores/toast';
  import { getInvokeErrorMessage } from '../../lib/utils/tauri-errors';
  import { formatEventStart, viewerTimeZone } from '../../lib/squad/squad-event-display';
  import {
    addCivilDays,
    buildMonthCells,
    buildWeekCells,
    emptyCalendarFilters,
    filterCalendarEvents,
    groupEventsByCivilDate,
    parseYearMonth,
    unixToViewerCivilDate,
    weekStartMonday,
    type CalendarLayout,
    type CalendarRsvpFilter,
    type MyCalendarFilters,
  } from '../../lib/calendar/my-calendar';

  const viewerZone = viewerTimeZone();
  const today = unixToViewerCivilDate(Math.floor(Date.now() / 1000), viewerZone);

  let layout = $state<CalendarLayout>('week');
  let filters = $state<MyCalendarFilters>(emptyCalendarFilters());
  let anchor = $state(today);
  let events = $state<SquadEventDto[]>([]);
  let loading = $state(false);
  let loadError = $state('');
  let exporting = $state(false);
  let confirmOffline = $state(false);

  const timeOpts = $derived({ locale: $locale ?? undefined, clockFormat: $eventTimeFormat });
  const filtered = $derived(filterCalendarEvents(events, filters));
  const byDate = $derived(groupEventsByCivilDate(filtered, viewerZone));
  const weekStart = $derived(weekStartMonday(anchor));
  const { year, monthIndex0 } = $derived(parseYearMonth(anchor));
  const cells = $derived(
    layout === 'week' ? buildWeekCells(weekStart, byDate) : buildMonthCells(year, monthIndex0, byDate),
  );
  const parentOptions = $derived(
    [...new Map($squads.map((s) => [s.id, s.name] as const)).entries()].sort((a, b) =>
      a[1].localeCompare(b[1]),
    ),
  );
  const channelOptions = $derived.by(() => {
    const parent = filters.parentId;
    const rows = $squads.filter((s) => !parent || s.id === parent);
    const map = new Map<string, string>();
    for (const s of rows) {
      for (const ch of s.channels ?? []) {
        if (ch.groupId) map.set(ch.groupId, ch.name);
      }
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  });
  const rangeLabel = $derived(
    layout === 'week'
      ? `${weekStart} – ${addCivilDays(weekStart, 6)}`
      : new Intl.DateTimeFormat($locale ?? undefined, { month: 'long', year: 'numeric' }).format(
          new Date(Date.UTC(year, monthIndex0, 1)),
        ),
  );

  let loadGen = 0;
  async function reload() {
    const gen = ++loadGen;
    loading = true;
    loadError = '';
    try {
      const rows = await listMyCalendarEvents();
      if (gen !== loadGen) return;
      events = rows;
    } catch (e) {
      if (gen !== loadGen) return;
      loadError = getInvokeErrorMessage(e) || $t('events.calendar.errorLoad');
    } finally {
      if (gen === loadGen) loading = false;
    }
  }

  const replicaBump = $derived(
    Object.values($squadEventReplicaNonceByParentId).reduce((sum, n) => sum + n, 0),
  );

  $effect(() => {
    void replicaBump;
    void reload();
  });

  function shift(delta: number) {
    if (layout === 'week') {
      anchor = addCivilDays(weekStart, delta * 7);
    } else {
      const m = monthIndex0 + delta;
      const y = year + Math.floor(m / 12);
      const mi = ((m % 12) + 12) % 12;
      anchor = `${y}-${String(mi + 1).padStart(2, '0')}-01`;
    }
  }

  function openEvent(ev: SquadEventDto) {
    focusSquadEvent(ev.parentId, ev.id);
  }

  function squadName(parentId: string): string {
    return $squads.find((s) => s.id === parentId)?.name ?? parentId.slice(0, 8);
  }

  async function runExport(includeLocations: boolean) {
    exporting = true;
    try {
      const filename = await exportSquadEventsIcs({
        eventIds: filtered.map((e) => e.id),
        includeLocations,
      });
      confirmOffline = false;
      showToast($t('events.calendar.exported', { values: { filename } }));
    } catch (e) {
      const msg = getInvokeErrorMessage(e);
      if (msg.includes('ics_offline_location_confirm')) {
        confirmOffline = true;
      } else {
        showToast(msg || $t('events.calendar.errorExport'));
      }
    } finally {
      exporting = false;
    }
  }

  function onRsvpChange(value: string) {
    filters = { ...filters, rsvp: value as CalendarRsvpFilter };
  }
</script>

<div class="calendar-view">
  <div class="calendar-header">
    <h2 class="calendar-title">{$t('events.calendar.title')}</h2>
    <div class="calendar-header-actions">
      <RefreshIconButton
        spinning={loading}
        ariaLabel={$t('events.calendar.refreshAria')}
        title={$t('events.calendar.refreshAria')}
        onclick={() => void reload()}
      />
      <button
        type="button"
        class="calendar-export"
        disabled={exporting || filtered.length === 0}
        onclick={() => void runExport(false)}
      >
        {$t('events.calendar.export')}
      </button>
    </div>
  </div>

  <div class="calendar-toolbar">
    <div class="calendar-layouts" role="group" aria-label={$t('events.calendar.layoutAria')}>
      <button type="button" class:active={layout === 'week'} onclick={() => (layout = 'week')}>
        {$t('events.calendar.week')}
      </button>
      <button type="button" class:active={layout === 'month'} onclick={() => (layout = 'month')}>
        {$t('events.calendar.month')}
      </button>
    </div>
    <div class="calendar-range">
      <button type="button" onclick={() => shift(-1)} aria-label={$t('events.calendar.prevAria')}>‹</button>
      <span>{rangeLabel}</span>
      <button type="button" onclick={() => shift(1)} aria-label={$t('events.calendar.nextAria')}>›</button>
      <button type="button" class="calendar-today" onclick={() => (anchor = today)}>
        {$t('events.calendar.today')}
      </button>
    </div>
    <div class="calendar-filters">
      <label>
        <span class="sr-only">{$t('events.calendar.filterSquad')}</span>
        <select
          value={filters.parentId ?? ''}
          onchange={(e) => {
            const parentId = e.currentTarget.value || null;
            filters = { ...filters, parentId, channelId: null };
          }}
        >
          <option value="">{$t('events.calendar.allSquads')}</option>
          {#each parentOptions as [id, name] (id)}
            <option value={id}>{name}</option>
          {/each}
        </select>
      </label>
      <label>
        <span class="sr-only">{$t('events.calendar.filterChannel')}</span>
        <select
          value={filters.channelId ?? ''}
          onchange={(e) => {
            filters = { ...filters, channelId: e.currentTarget.value || null };
          }}
        >
          <option value="">{$t('events.calendar.allChannels')}</option>
          {#each channelOptions as [id, name] (id)}
            <option value={id}>#{name}</option>
          {/each}
        </select>
      </label>
      <label>
        <span class="sr-only">{$t('events.calendar.filterRsvp')}</span>
        <select value={filters.rsvp} onchange={(e) => onRsvpChange(e.currentTarget.value)}>
          <option value="any">{$t('events.calendar.rsvpAny')}</option>
          <option value="accepted">{$t('events.calendar.rsvpAccepted')}</option>
          <option value="tentative">{$t('events.calendar.rsvpTentative')}</option>
          <option value="declined">{$t('events.calendar.rsvpDeclined')}</option>
          <option value="none">{$t('events.calendar.rsvpNone')}</option>
        </select>
      </label>
    </div>
  </div>

  {#if confirmOffline}
    <div class="calendar-warn" role="alertdialog" aria-labelledby="ics-warn-title">
      <p id="ics-warn-title">{$t('events.calendar.offlineWarn')}</p>
      <div class="calendar-warn-actions">
        <button type="button" onclick={() => (confirmOffline = false)}>{$t('events.calendar.offlineWarnCancel')}</button>
        <button type="button" class="primary" disabled={exporting} onclick={() => void runExport(true)}>
          {$t('events.calendar.offlineWarnConfirm')}
        </button>
      </div>
    </div>
  {/if}

  {#if loadError}
    <p class="calendar-error">{loadError}</p>
  {:else if !loading && filtered.length === 0}
    <p class="calendar-empty">{$t('events.calendar.empty')}</p>
  {/if}

  <div class="calendar-grid" class:week={layout === 'week'} class:month={layout === 'month'}>
    {#each ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as dayKey (dayKey)}
      <div class="calendar-dow">{$t(`events.calendar.dow.${dayKey}`)}</div>
    {/each}
    {#each cells as cell (cell.date)}
      <div class="calendar-cell" class:outside={!cell.inMonth} class:today={cell.date === today}>
        <div class="calendar-daynum">{Number(cell.date.slice(8))}</div>
        <ul class="calendar-events">
          {#each cell.events.slice(0, layout === 'month' ? 3 : 8) as ev (ev.id)}
            <li>
              <button
                type="button"
                class="calendar-event"
                class:cancelled={ev.status === 'cancelled'}
                onclick={() => openEvent(ev)}
                title={`${squadName(ev.parentId)} · ${formatEventStart(ev, timeOpts)}`}
              >
                <span class="calendar-event-time">{formatEventStart(ev, timeOpts)}</span>
                <span class="calendar-event-title">{ev.title}</span>
                <span class="calendar-event-squad">{squadName(ev.parentId)}</span>
              </button>
            </li>
          {/each}
          {#if cell.events.length > (layout === 'month' ? 3 : 8)}
            <li class="calendar-more">
              {$t('events.calendar.more', { values: { count: cell.events.length - (layout === 'month' ? 3 : 8) } })}
            </li>
          {/if}
        </ul>
      </div>
    {/each}
  </div>
</div>

<style>
  .calendar-view {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background-color: var(--border-subtle);
  }

  .calendar-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 16px;
    background: var(--bg-elevated);
    border-bottom: 1px solid var(--border-subtle);
  }

  .calendar-title {
    margin: 0;
    font-size: 1.0625rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .calendar-header-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .calendar-export,
  .calendar-today,
  .calendar-layouts button,
  .calendar-range button,
  .calendar-warn-actions button {
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    background: var(--bg-elevated);
    color: var(--text-primary);
    padding: 6px 10px;
    font-size: 0.8125rem;
    cursor: pointer;
  }

  .calendar-export:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .calendar-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    padding: 10px 16px;
    background: var(--bg-elevated);
    border-bottom: 1px solid var(--border-subtle);
  }

  .calendar-layouts {
    display: inline-flex;
    gap: 4px;
  }

  .calendar-layouts button.active {
    background: var(--brand);
    color: var(--on-brand);
    border-color: transparent;
  }

  .calendar-range {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--text-primary);
    font-weight: 500;
  }

  .calendar-filters {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-left: auto;
  }

  .calendar-filters select {
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    background: var(--bg-page);
    color: var(--text-primary);
    padding: 6px 8px;
    font-size: 0.8125rem;
  }

  .calendar-warn {
    margin: 12px 16px 0;
    padding: 12px;
    border-radius: 8px;
    background: var(--bg-elevated);
    border: 1px solid var(--border-subtle);
    color: var(--text-primary);
  }

  .calendar-warn-actions {
    display: flex;
    gap: 8px;
    margin-top: 8px;
  }

  .calendar-warn-actions .primary {
    background: var(--brand);
    color: var(--on-brand);
    border-color: transparent;
  }

  .calendar-error,
  .calendar-empty {
    margin: 12px 16px;
    color: var(--text-muted);
  }

  .calendar-grid {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 1px;
    padding: 1px;
    overflow: auto;
    background: var(--border-subtle);
  }

  .calendar-dow {
    padding: 8px;
    text-align: center;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--text-muted);
    background: var(--bg-elevated);
  }

  .calendar-cell {
    min-height: 88px;
    padding: 6px;
    background: var(--bg-page);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .calendar-cell.outside {
    background: var(--bg-elevated);
    opacity: 0.7;
  }

  .calendar-cell.today {
    outline: 1px solid var(--brand);
    outline-offset: -1px;
  }

  .calendar-daynum {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--text-muted);
  }

  .calendar-events {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-height: 0;
  }

  .calendar-event {
    width: 100%;
    text-align: left;
    border: none;
    border-radius: 4px;
    background: var(--bg-hover);
    color: var(--text-primary);
    padding: 4px 6px;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .calendar-event.cancelled {
    text-decoration: line-through;
    opacity: 0.7;
  }

  .calendar-event-time,
  .calendar-event-squad {
    font-size: 0.6875rem;
    color: var(--text-muted);
  }

  .calendar-event-title {
    font-size: 0.75rem;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .calendar-more {
    font-size: 0.6875rem;
    color: var(--text-muted);
    padding: 2px 4px;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
</style>
