import type { CommonsPublicEventDto, CommonsPublicEventPlace } from '../api/commons-events';
import { regionMatchesFilter } from './regions';

export type CommonsEventsPlaceFilter = 'all' | 'irl' | 'online';

export function isCommonsPublicEventActive(
  event: CommonsPublicEventDto,
  nowSecs = Math.floor(Date.now() / 1000)
): boolean {
  return !event.cancelled && event.status !== 'cancelled' && event.expiresAt > nowSecs;
}

export function eventSortKey(event: CommonsPublicEventDto): number {
  if (event.startUnix != null) return event.startUnix;
  if (event.startDate) {
    const t = Date.parse(`${event.startDate}T00:00:00Z`);
    return Number.isFinite(t) ? Math.floor(t / 1000) : event.createdAt;
  }
  return event.createdAt;
}

export function filterCommonsPublicEvents(
  events: CommonsPublicEventDto[],
  options: {
    placeFilter?: CommonsEventsPlaceFilter;
    regionCode?: string | null;
    nowSecs?: number;
  } = {}
): CommonsPublicEventDto[] {
  const placeFilter = options.placeFilter ?? 'all';
  const regionCode = options.regionCode?.trim() || null;
  const nowSecs = options.nowSecs ?? Math.floor(Date.now() / 1000);
  return events
    .filter((e) => isCommonsPublicEventActive(e, nowSecs))
    .filter((e) => {
      if (placeFilter === 'all') return true;
      if (placeFilter === 'irl') return e.place === 'offline';
      return e.place === 'online';
    })
    .filter((e) => {
      if (!regionCode) return true;
      if (e.place === 'online') return true;
      return (e.regionCode ?? '').toLowerCase() === regionCode.toLowerCase()
        || (e.regionCode ?? '').toLowerCase().startsWith(`${regionCode.toLowerCase()}-`)
        || regionCode.toLowerCase().startsWith(`${(e.regionCode ?? '').toLowerCase()}-`);
    })
    .sort((a, b) => eventSortKey(a) - eventSortKey(b));
}

export function groupCommonsPublicEventsByDate(
  events: CommonsPublicEventDto[],
  viewerTzid: string
): { dateKey: string; events: CommonsPublicEventDto[] }[] {
  const groups = new Map<string, CommonsPublicEventDto[]>();
  for (const event of events) {
    const key = dateKeyForEvent(event, viewerTzid);
    const list = groups.get(key) ?? [];
    list.push(event);
    groups.set(key, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKey, list]) => ({ dateKey, events: list }));
}

function dateKeyForEvent(event: CommonsPublicEventDto, viewerTzid: string): string {
  if (event.startDate) return event.startDate;
  if (event.startUnix != null) {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: viewerTzid,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(event.startUnix * 1000));
    } catch {
      return new Date(event.startUnix * 1000).toISOString().slice(0, 10);
    }
  }
  return 'unknown';
}

function followedTagSet(tags: readonly string[] | undefined): Set<string> {
  return new Set((tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean));
}

function eventMatchesTags(event: CommonsPublicEventDto, followed: ReadonlySet<string>): boolean {
  if (followed.size === 0) return false;
  return event.tags.some((tag) => followed.has(tag.toLowerCase()));
}

export function upcomingCommonsPublicEvents(
  events: CommonsPublicEventDto[],
  limit: number,
  nowSecs = Math.floor(Date.now() / 1000),
  prefs: { followedTags?: readonly string[] } = {}
): CommonsPublicEventDto[] {
  const active = filterCommonsPublicEvents(events, { nowSecs });
  const followed = followedTagSet(prefs.followedTags);
  if (followed.size === 0) return active.slice(0, limit);
  const matched = active.filter((event) => eventMatchesTags(event, followed));
  const rest = active.filter((event) => !eventMatchesTags(event, followed));
  return [...matched, ...rest].slice(0, limit);
}

/** Next online event, and the next in-person event in the viewer's region. */
export function pickFirstPublicEvents(
  events: CommonsPublicEventDto[],
  options: { regionCode?: string | null; nowSecs?: number } = {}
): { online: CommonsPublicEventDto | null; regional: CommonsPublicEventDto | null } {
  const nowSecs = options.nowSecs ?? Math.floor(Date.now() / 1000);
  const active = filterCommonsPublicEvents(events, { nowSecs });
  const online = active.find((event) => event.place === 'online') ?? null;
  const regionCode = options.regionCode?.trim() || null;
  const regional = regionCode
    ? active.find(
        (event) =>
          event.place === 'offline' && regionMatchesFilter(event.regionCode, regionCode)
      ) ?? null
    : null;
  return { online, regional };
}

export function placeLabelKey(place: CommonsPublicEventPlace): string {
  return place === 'offline' ? 'commons.events.placeIrl' : 'commons.events.placeOnline';
}
