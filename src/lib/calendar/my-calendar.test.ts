import { describe, expect, it } from 'vitest';
import type { SquadEventDto } from '../api/squad-events';
import {
  buildMonthCells,
  buildWeekCells,
  eventCivilDate,
  filterCalendarEvents,
  groupEventsByCivilDate,
  weekStartMonday,
} from './my-calendar';

function event(partial: Partial<SquadEventDto> & Pick<SquadEventDto, 'id' | 'parentId'>): SquadEventDto {
  return {
    mlsGroupId: 'g',
    seriesId: null,
    kind: 31923,
    title: 'T',
    summary: '',
    startUnix: null,
    endUnix: null,
    startDate: null,
    endDate: null,
    startTzid: 'UTC',
    place: 'online',
    location: 'https://example.com',
    channelId: null,
    status: 'active',
    authorNpub: 'npub1',
    createdAtMs: 0,
    updatedAtMs: 0,
    updatedByNpub: 'npub1',
    rsvps: [],
    myRsvp: null,
    canEdit: false,
    ...partial,
  };
}

describe('my-calendar helpers', () => {
  it('maps timed starts into the viewer zone civil day', () => {
    // 2026-06-16 05:00 UTC → 16th UTC, still 15th in Pacific.
    const ev = event({ id: 'a', parentId: 'p1', startUnix: 1781586000 });
    expect(eventCivilDate(ev, 'UTC')).toBe('2026-06-16');
    expect(eventCivilDate(ev, 'America/Los_Angeles')).toBe('2026-06-15');
  });

  it('keeps all-day starts on the stored civil date', () => {
    const ev = event({
      id: 'b',
      parentId: 'p1',
      kind: 31922,
      startDate: '2026-07-04',
      startUnix: null,
    });
    expect(eventCivilDate(ev, 'America/New_York')).toBe('2026-07-04');
  });

  it('filters by squad, channel, and RSVP', () => {
    const rows = [
      event({ id: '1', parentId: 'a', channelId: 'c1', myRsvp: 'accepted' }),
      event({ id: '2', parentId: 'a', channelId: 'c2', myRsvp: 'declined' }),
      event({ id: '3', parentId: 'b', channelId: 'c1', myRsvp: null }),
    ];
    expect(filterCalendarEvents(rows, { parentId: 'a', channelId: null, rsvp: 'any' }).map((e) => e.id)).toEqual([
      '1',
      '2',
    ]);
    expect(
      filterCalendarEvents(rows, { parentId: null, channelId: 'c1', rsvp: 'accepted' }).map((e) => e.id),
    ).toEqual(['1']);
    expect(filterCalendarEvents(rows, { parentId: null, channelId: null, rsvp: 'none' }).map((e) => e.id)).toEqual([
      '3',
    ]);
  });

  it('builds a Monday week and a six-row month grid', () => {
    expect(weekStartMonday('2026-12-16')).toBe('2026-12-14'); // Wed → Mon
    const byDate = groupEventsByCivilDate(
      [
        event({ id: '1', parentId: 'p', kind: 31922, startDate: '2026-12-15', startUnix: null }),
        event({ id: '2', parentId: 'p', kind: 31922, startDate: '2026-12-20', startUnix: null }),
      ],
      'UTC',
    );
    const week = buildWeekCells('2026-12-14', byDate);
    expect(week).toHaveLength(7);
    expect(week[1]?.events.map((e) => e.id)).toEqual(['1']);
    const month = buildMonthCells(2026, 11, byDate);
    expect(month).toHaveLength(42);
    expect(month[0]?.date).toBe('2026-11-30');
    expect(month.find((c) => c.date === '2026-12-20')?.events.map((e) => e.id)).toEqual(['2']);
  });
});
