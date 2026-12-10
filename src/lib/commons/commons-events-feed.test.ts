import { describe, expect, it } from 'vitest';
import type { CommonsPublicEventDto } from '../api/commons-events';
import {
  filterCommonsPublicEvents,
  groupCommonsPublicEventsByDate,
  isCommonsPublicEventActive,
  pickFirstPublicEvents,
  upcomingCommonsPublicEvents,
} from './commons-events-feed';

function event(partial: Partial<CommonsPublicEventDto> & Pick<CommonsPublicEventDto, 'eventId'>): CommonsPublicEventDto {
  const now = Math.floor(Date.now() / 1000);
  return {
    dTag: `pacto-commons/event/g/${partial.eventId}`,
    authorNpub: 'npub1host',
    authorPubkey: 'pkhost',
    kind: 31923,
    title: 'Meetup',
    summary: '',
    startUnix: now + 3600,
    endUnix: now + 7200,
    startDate: null,
    endDate: null,
    startTzid: 'America/New_York',
    place: 'offline',
    onlineLink: null,
    regionCode: 'us-ca-bayarea',
    tags: [],
    status: 'active',
    expiresAt: now + 86_400,
    squadId: 'squad1',
    squadName: 'Crew',
    squadIconUrl: null,
    mlsGroupId: 'g',
    mlsEventId: partial.eventId,
    createdAt: now,
    updatedAt: now,
    cancelled: false,
    rsvpAccepted: 0,
    rsvpTentative: 0,
    rsvpDeclined: 0,
    myRsvp: null,
    ...partial,
  };
}

describe('commons-events-feed', () => {
  it('drops cancelled and expired events', () => {
    const now = 1_700_000_000;
    expect(
      isCommonsPublicEventActive(event({ eventId: 'a', cancelled: true, expiresAt: now + 10 }), now)
    ).toBe(false);
    expect(
      isCommonsPublicEventActive(event({ eventId: 'b', expiresAt: now - 1 }), now)
    ).toBe(false);
    expect(
      isCommonsPublicEventActive(event({ eventId: 'c', expiresAt: now + 1 }), now)
    ).toBe(true);
  });

  it('filters by place and region ancestry', () => {
    const now = 1_700_000_000;
    const list = [
      event({ eventId: 'irl', place: 'offline', regionCode: 'us-ca-bayarea', startUnix: now + 10, expiresAt: now + 100 }),
      event({ eventId: 'online', place: 'online', regionCode: null, startUnix: now + 20, expiresAt: now + 100 }),
      event({ eventId: 'other', place: 'offline', regionCode: 'us-ny-nyc', startUnix: now + 30, expiresAt: now + 100 }),
    ];
    expect(filterCommonsPublicEvents(list, { placeFilter: 'online', nowSecs: now }).map((e) => e.eventId)).toEqual([
      'online',
    ]);
    expect(
      filterCommonsPublicEvents(list, { placeFilter: 'irl', regionCode: 'us-ca', nowSecs: now }).map((e) => e.eventId)
    ).toEqual(['irl']);
    expect(
      filterCommonsPublicEvents(list, { regionCode: 'us-ca', nowSecs: now }).map((e) => e.eventId)
    ).toEqual(['irl', 'online']);
  });

  it('groups by viewer-local date and returns upcoming mosaic slice', () => {
    const now = 1_700_000_000;
    const list = [
      event({
        eventId: 'later',
        startUnix: now + 100_000,
        expiresAt: now + 200_000,
        startDate: null,
      }),
      event({
        eventId: 'sooner',
        startUnix: now + 10,
        expiresAt: now + 200_000,
        startDate: null,
      }),
    ];
    const upcoming = upcomingCommonsPublicEvents(list, 1, now);
    expect(upcoming.map((e) => e.eventId)).toEqual(['sooner']);
    const groups = groupCommonsPublicEventsByDate(upcoming, 'UTC');
    expect(groups.length).toBe(1);
    expect(groups[0]?.events[0]?.eventId).toBe('sooner');
  });

  it('prefers followed tags in the upcoming slice and splits first events', () => {
    const now = 1_700_000_000;
    const list = [
      event({
        eventId: 'plain',
        place: 'online',
        tags: ['art'],
        regionCode: null,
        startUnix: now + 10,
        expiresAt: now + 100,
      }),
      event({
        eventId: 'tagged',
        place: 'online',
        tags: ['neo'],
        regionCode: null,
        startUnix: now + 50,
        expiresAt: now + 100,
      }),
      event({
        eventId: 'bay',
        place: 'offline',
        regionCode: 'us-ca-bayarea',
        startUnix: now + 20,
        expiresAt: now + 100,
      }),
    ];
    expect(
      upcomingCommonsPublicEvents(list, 1, now, { followedTags: ['neo'] }).map((e) => e.eventId)
    ).toEqual(['tagged']);
    const first = pickFirstPublicEvents(list, { regionCode: 'us-ca', nowSecs: now });
    expect(first.online?.eventId).toBe('plain');
    expect(first.regional?.eventId).toBe('bay');
    expect(pickFirstPublicEvents(list, { nowSecs: now }).regional).toBeNull();
  });
});
