import { describe, expect, it } from 'vitest';
import type { CommonsBroadcastDto } from './types';
import {
  HERE_NOW_MIN,
  broadcastRingProgress,
  jitterRemainingMinutes,
  liveSquareToFeedFilters,
  pickHereNow,
} from './commons-live-square';

const now = 1_700_000_000;

function dto(partial: Partial<CommonsBroadcastDto> & Pick<CommonsBroadcastDto, 'eventId' | 'authorNpub'>): CommonsBroadcastDto {
  return {
    subject: 'user',
    subjectId: partial.authorNpub,
    message: 'hi',
    durationHours: 24,
    expiresAt: now + 3600,
    tags: ['neo'],
    createdAt: now - 10,
    ...partial,
  };
}

describe('liveSquareToFeedFilters', () => {
  it('maps All / New here / Squads', () => {
    expect(liveSquareToFeedFilters('all')).toEqual({
      subjectFilter: 'both',
      audienceFilter: 'any',
    });
    expect(liveSquareToFeedFilters('new_here')).toEqual({
      subjectFilter: 'users',
      audienceFilter: 'new_user',
    });
    expect(liveSquareToFeedFilters('squads')).toEqual({
      subjectFilter: 'squads',
      audienceFilter: 'any',
    });
  });
});

describe('jitterRemainingMinutes', () => {
  it('is deterministic for the same event id', () => {
    const a = jitterRemainingMinutes('evt-abc', 20);
    const b = jitterRemainingMinutes('evt-abc', 20);
    expect(a).toBe(b);
    expect(a).toBeGreaterThanOrEqual(1);
    expect(Math.abs(a - 20)).toBeLessThanOrEqual(2);
  });

  it('returns 0 when remaining is non-positive', () => {
    expect(jitterRemainingMinutes('evt', 0)).toBe(0);
  });
});

describe('broadcastRingProgress', () => {
  it('returns remaining fraction of TTL', () => {
    expect(
      broadcastRingProgress({ durationHours: 24, expiresAt: now + 12 * 3600 }, now)
    ).toBeCloseTo(0.5, 5);
  });
});

describe('pickHereNow', () => {
  it('excludes expired broadcasts', () => {
    const list = pickHereNow(
      [
        dto({ eventId: 'a', authorNpub: 'npub1a', expiresAt: now - 1, createdAt: now }),
        dto({ eventId: 'b', authorNpub: 'npub1b', expiresAt: now + 60, createdAt: now }),
      ],
      { nowSecs: now, min: 1 }
    );
    expect(list.map((b) => b.eventId)).toEqual(['b']);
  });

  it('dedupes by author preferring user over squad', () => {
    const list = pickHereNow(
      [
        dto({
          eventId: 'squad',
          authorNpub: 'npub1same',
          subject: 'squad',
          subjectId: 'g1',
          squadName: 'Neo',
          createdAt: now,
          expiresAt: now + 100,
        }),
        dto({
          eventId: 'user',
          authorNpub: 'npub1same',
          subject: 'user',
          createdAt: now - 5,
          expiresAt: now + 100,
        }),
      ],
      { nowSecs: now, min: 1 }
    );
    expect(list).toHaveLength(1);
    expect(list[0].eventId).toBe('user');
  });

  it(`pads with other active broadcasts when under ${HERE_NOW_MIN}`, () => {
    const list = pickHereNow(
      [
        dto({ eventId: 'u1', authorNpub: 'npub1a', createdAt: now, expiresAt: now + 100 }),
        dto({
          eventId: 'r1',
          authorNpub: 'npub1a',
          subject: 'squad',
          subjectId: 'g1',
          slot: 'recruiting',
          createdAt: now - 1,
          expiresAt: now + 100,
        }),
        dto({ eventId: 'u2', authorNpub: 'npub1b', createdAt: now - 2, expiresAt: now + 100 }),
      ],
      { nowSecs: now, min: HERE_NOW_MIN }
    );
    expect(list.length).toBeGreaterThanOrEqual(3);
    expect(list.map((b) => b.eventId)).toEqual(expect.arrayContaining(['u1', 'u2', 'r1']));
  });
});
