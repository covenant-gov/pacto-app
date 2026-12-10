import { describe, expect, it } from 'vitest';
import { pickFeaturedBroadcast, pickRecruitingSquadBroadcasts } from './commons-featured';
import type { CommonsBroadcastDto } from './types';

const now = Math.floor(Date.now() / 1000);

function row(
  overrides: Partial<CommonsBroadcastDto> & Pick<CommonsBroadcastDto, 'eventId'>
): CommonsBroadcastDto {
  return {
    authorNpub: 'npub1',
    subject: 'user',
    subjectId: 'npub1',
    message: 'hello',
    durationHours: 24,
    expiresAt: now + 3600,
    tags: ['neo'],
    createdAt: now,
    ...overrides,
  };
}

describe('pickFeaturedBroadcast', () => {
  it('returns null when nothing is active', () => {
    expect(
      pickFeaturedBroadcast([row({ eventId: 'old', expiresAt: now - 1 })], { nowSecs: now })
    ).toBeNull();
  });

  it('falls back to the newest active broadcast', () => {
    const picked = pickFeaturedBroadcast(
      [
        row({ eventId: 'old', createdAt: now - 10 }),
        row({ eventId: 'new', createdAt: now, tags: ['dao'] }),
      ],
      { nowSecs: now }
    );
    expect(picked?.eventId).toBe('new');
  });

  it('prefers followed tags over newer unrelated broadcasts', () => {
    const picked = pickFeaturedBroadcast(
      [
        row({ eventId: 'hot', createdAt: now, tags: ['art'] }),
        row({ eventId: 'follow', createdAt: now - 5, tags: ['neo'] }),
      ],
      { followedTags: ['neo'], nowSecs: now }
    );
    expect(picked?.eventId).toBe('follow');
  });

  it('prefers region matches, then newest', () => {
    const picked = pickFeaturedBroadcast(
      [
        row({ eventId: 'far', createdAt: now, regionCode: 'us-ny-newyork' }),
        row({ eventId: 'near', createdAt: now - 2, regionCode: 'us-ca-bayarea' }),
      ],
      { regionCode: 'us-ca', nowSecs: now }
    );
    expect(picked?.eventId).toBe('near');
  });

  it('treats followed region codes like home region', () => {
    const picked = pickFeaturedBroadcast(
      [
        row({ eventId: 'far', createdAt: now, regionCode: 'us-ny-newyork' }),
        row({ eventId: 'trip', createdAt: now - 2, regionCode: 'es-ct-barcelona' }),
      ],
      { followedRegionCodes: ['es-ct-barcelona'], nowSecs: now }
    );
    expect(picked?.eventId).toBe('trip');
  });

  it('parent followed region matches metro broadcasts', () => {
    const picked = pickFeaturedBroadcast(
      [row({ eventId: 'bay', createdAt: now - 3, regionCode: 'us-ca-bayarea' })],
      { followedRegionCodes: ['us-ca'], nowSecs: now }
    );
    expect(picked?.eventId).toBe('bay');
  });

  it('prefers followed+region over followed-only', () => {
    const picked = pickFeaturedBroadcast(
      [
        row({ eventId: 'tag-only', createdAt: now, tags: ['neo'], regionCode: 'us-ny-newyork' }),
        row({
          eventId: 'both',
          createdAt: now - 1,
          tags: ['neo'],
          regionCode: 'us-ca-bayarea',
        }),
      ],
      { followedTags: ['neo'], regionCode: 'us-ca', nowSecs: now }
    );
    expect(picked?.eventId).toBe('both');
  });
});

describe('pickRecruitingSquadBroadcasts', () => {
  it('prefers non-general slots when present', () => {
    const list = pickRecruitingSquadBroadcasts(
      [
        row({
          eventId: 'g',
          subject: 'squad',
          subjectId: 's1',
          slot: 'general',
          squadName: 'Alpha',
          createdAt: now,
        }),
        row({
          eventId: 'r',
          subject: 'squad',
          subjectId: 's1',
          slot: 'recruiting',
          squadName: 'Alpha',
          createdAt: now - 1,
        }),
      ],
      3,
      now
    );
    expect(list.map((b) => b.eventId)).toEqual(['r']);
  });

  it('sorts followed-tag recruiting cards ahead of other recruiting cards', () => {
    const list = pickRecruitingSquadBroadcasts(
      [
        row({
          eventId: 'other',
          subject: 'squad',
          subjectId: 's2',
          slot: 'recruiting',
          tags: ['art'],
          squadName: 'Other',
          createdAt: now,
        }),
        row({
          eventId: 'match',
          subject: 'squad',
          subjectId: 's1',
          slot: 'recruiting',
          tags: ['neo'],
          squadName: 'Match',
          createdAt: now - 5,
        }),
      ],
      3,
      now,
      { followedTags: ['neo'] }
    );
    expect(list.map((b) => b.eventId)).toEqual(['match', 'other']);
  });

  it('falls back to any live squad broadcast', () => {
    const list = pickRecruitingSquadBroadcasts(
      [
        row({
          eventId: 'g',
          subject: 'squad',
          subjectId: 's1',
          slot: 'general',
          squadName: 'Alpha',
        }),
        row({ eventId: 'u', subject: 'user', subjectId: 'npub1' }),
      ],
      3,
      now
    );
    expect(list.map((b) => b.eventId)).toEqual(['g']);
  });
});
