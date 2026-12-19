import type { SquadEventDto, SquadEventRsvpStatus } from '../api/squad-events';

export type CalendarLayout = 'week' | 'month';
export type CalendarRsvpFilter = 'any' | 'none' | SquadEventRsvpStatus;

export interface MyCalendarFilters {
  parentId: string | null;
  channelId: string | null;
  rsvp: CalendarRsvpFilter;
}

export interface CalendarDayCell {
  /** Viewer-local civil date `YYYY-MM-DD`. */
  date: string;
  inMonth: boolean;
  events: SquadEventDto[];
}

const CIVIL_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Viewer-local civil date for a timed start, or the stored all-day start date. */
export function eventCivilDate(event: SquadEventDto, viewerZone: string): string | null {
  if (event.kind === 31922) {
    const d = event.startDate?.trim() ?? '';
    return CIVIL_RE.test(d) ? d : null;
  }
  if (event.startUnix == null) return null;
  return unixToViewerCivilDate(event.startUnix, viewerZone);
}

export function unixToViewerCivilDate(unix: number, viewerZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: viewerZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(unix * 1000));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function addCivilDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Monday-based week containing `date`. */
export function weekStartMonday(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const dow = utc.getUTCDay(); // 0 Sun … 6 Sat
  const delta = dow === 0 ? -6 : 1 - dow;
  return addCivilDays(date, delta);
}

export function monthGridStart(year: number, monthIndex0: number): string {
  const first = `${year}-${String(monthIndex0 + 1).padStart(2, '0')}-01`;
  return weekStartMonday(first);
}

export function filterCalendarEvents(
  events: SquadEventDto[],
  filters: MyCalendarFilters,
): SquadEventDto[] {
  const parentId = filters.parentId?.trim() || null;
  const channelId = filters.channelId?.trim() || null;
  return events.filter((ev) => {
    if (parentId && ev.parentId !== parentId) return false;
    if (channelId && ev.channelId !== channelId) return false;
    if (filters.rsvp === 'any') return true;
    if (filters.rsvp === 'none') return ev.myRsvp == null;
    return ev.myRsvp === filters.rsvp;
  });
}

function eventSortKey(event: SquadEventDto): string {
  if (event.startUnix != null) return `t:${String(event.startUnix).padStart(12, '0')}:${event.id}`;
  return `d:${event.startDate ?? ''}:${event.id}`;
}

export function groupEventsByCivilDate(
  events: SquadEventDto[],
  viewerZone: string,
): Map<string, SquadEventDto[]> {
  const map = new Map<string, SquadEventDto[]>();
  for (const ev of events) {
    const date = eventCivilDate(ev, viewerZone);
    if (!date) continue;
    const list = map.get(date) ?? [];
    list.push(ev);
    map.set(date, list);
  }
  for (const list of map.values()) {
    list.sort((a, b) => eventSortKey(a).localeCompare(eventSortKey(b)));
  }
  return map;
}

export function buildWeekCells(
  weekStart: string,
  byDate: Map<string, SquadEventDto[]>,
): CalendarDayCell[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addCivilDays(weekStart, i);
    return { date, inMonth: true, events: byDate.get(date) ?? [] };
  });
}

export function buildMonthCells(
  year: number,
  monthIndex0: number,
  byDate: Map<string, SquadEventDto[]>,
): CalendarDayCell[] {
  const start = monthGridStart(year, monthIndex0);
  const monthPrefix = `${year}-${String(monthIndex0 + 1).padStart(2, '0')}`;
  return Array.from({ length: 42 }, (_, i) => {
    const date = addCivilDays(start, i);
    return {
      date,
      inMonth: date.startsWith(monthPrefix),
      events: byDate.get(date) ?? [],
    };
  });
}

export function parseYearMonth(anchor: string): { year: number; monthIndex0: number } {
  const [y, m] = anchor.slice(0, 7).split('-').map(Number);
  return { year: y, monthIndex0: m - 1 };
}

export function emptyCalendarFilters(): MyCalendarFilters {
  return { parentId: null, channelId: null, rsvp: 'any' };
}
