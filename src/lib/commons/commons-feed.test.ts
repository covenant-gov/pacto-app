import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COMMONS_FEED_FILTERS,
  filterCommonsBroadcasts,
  prepareCommonsFeed,
  sortCommonsBroadcasts,
} from './commons-feed';
import type { CommonsBroadcastDto } from './types';

const now = Math.floor(Date.now() / 1000);

function row(overrides: Partial<CommonsBroadcastDto> & Pick<CommonsBroadcastDto, 'eventId'>): CommonsBroadcastDto {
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

describe('filterCommonsBroadcasts', () => {
  it('drops expired broadcasts', () => {
    const list = filterCommonsBroadcasts(
      [row({ eventId: 'a', expiresAt: now - 1 })],
      DEFAULT_COMMONS_FEED_FILTERS,
      now
    );
    expect(list).toHaveLength(0);
  });

  it('excludes hidden broadcast ids', () => {
    const list = filterCommonsBroadcasts(
      [row({ eventId: 'a' }), row({ eventId: 'b' })],
      DEFAULT_COMMONS_FEED_FILTERS,
      now,
      new Set(['a'])
    );
    expect(list.map((b) => b.eventId)).toEqual(['b']);
  });

  it('filters by subject', () => {
    const squads = filterCommonsBroadcasts(
      [
        row({ eventId: 'u', subject: 'user', subjectId: 'npub1' }),
        row({ eventId: 's', subject: 'squad', subjectId: 'g1', squadName: 'Alpha' }),
      ],
      { ...DEFAULT_COMMONS_FEED_FILTERS, subjectFilter: 'squads' },
      now
    );
    expect(squads.map((b) => b.eventId)).toEqual(['s']);
  });

  it('matches any selected tag when tagMatch is or', () => {
    const list = filterCommonsBroadcasts(
      [
        row({ eventId: 'a', tags: ['neo', 'dao'] }),
        row({ eventId: 'b', tags: ['neo'] }),
        row({ eventId: 'c', tags: ['art'] }),
      ],
      { ...DEFAULT_COMMONS_FEED_FILTERS, tags: ['neo', 'dao'], tagMatch: 'or' },
      now
    );
    expect(list.map((b) => b.eventId).sort()).toEqual(['a', 'b']);
  });

  it('hides broadcasts that include a muted tag', () => {
    const list = filterCommonsBroadcasts(
      [row({ eventId: 'a', tags: ['neo'] }), row({ eventId: 'b', tags: ['dao'] })],
      DEFAULT_COMMONS_FEED_FILTERS,
      now,
      new Set(),
      new Set(['neo'])
    );
    expect(list.map((b) => b.eventId)).toEqual(['b']);
  });

  it('requires every selected tag (AND)', () => {
    const list = filterCommonsBroadcasts(
      [
        row({ eventId: 'a', tags: ['neo', 'dao'] }),
        row({ eventId: 'b', tags: ['neo'] }),
        row({ eventId: 'c', tags: ['dao'] }),
      ],
      { ...DEFAULT_COMMONS_FEED_FILTERS, tags: ['neo', 'dao'] },
      now
    );
    expect(list.map((b) => b.eventId)).toEqual(['a']);
  });

  it('filters user audience', () => {
    const list = filterCommonsBroadcasts(
      [
        row({ eventId: 'n', audience: 'new_user' }),
        row({ eventId: 'a', audience: 'active_user' }),
      ],
      { ...DEFAULT_COMMONS_FEED_FILTERS, audienceFilter: 'new_user' },
      now
    );
    expect(list.map((b) => b.eventId)).toEqual(['n']);
  });

  it('treats a specific audience as AND, dropping squads', () => {
    const list = filterCommonsBroadcasts(
      [
        row({ eventId: 'u', subject: 'user', subjectId: 'npub1', audience: 'active_user' }),
        row({ eventId: 's', subject: 'squad', subjectId: 'g1', squadName: 'Alpha' }),
      ],
      { ...DEFAULT_COMMONS_FEED_FILTERS, audienceFilter: 'active_user' },
      now
    );
    expect(list.map((b) => b.eventId)).toEqual(['u']);
  });

  it('matches any tag in a category (OR)', () => {
    const list = filterCommonsBroadcasts(
      [
        row({ eventId: 'lib', tags: ['libertarian'] }),
        row({ eventId: 'right', tags: ['right'] }),
        row({ eventId: 'other', tags: ['dao'] }),
      ],
      { ...DEFAULT_COMMONS_FEED_FILTERS, categoryId: 'libertarianism' },
      now
    );
    expect(list.map((b) => b.eventId).sort()).toEqual(['lib', 'right']);
  });

  it('matches a featured group slug on its own tile', () => {
    const list = filterCommonsBroadcasts(
      [
        row({ eventId: 'featured', tags: ['anarchism'] }),
        row({ eventId: 'leaf', tags: ['black_block'] }),
        row({ eventId: 'other', tags: ['dao'] }),
      ],
      { ...DEFAULT_COMMONS_FEED_FILTERS, categoryId: 'anarchism' },
      now
    );
    expect(list.map((b) => b.eventId).sort()).toEqual(['featured', 'leaf']);
  });

  it('keeps custom tags in AND filters', () => {
    const list = filterCommonsBroadcasts(
      [
        row({ eventId: 'hit', tags: ['tenantunion', 'housing_coop'] }),
        row({ eventId: 'miss', tags: ['housing_coop'] }),
      ],
      { ...DEFAULT_COMMONS_FEED_FILTERS, tags: ['tenantunion'] },
      now
    );
    expect(list.map((b) => b.eventId)).toEqual(['hit']);
  });

  it('prefers focused tags over category when both are set', () => {
    const list = filterCommonsBroadcasts(
      [
        row({ eventId: 'both', tags: ['libertarian', 'right'] }),
        row({ eventId: 'lib-only', tags: ['libertarian'] }),
      ],
      { ...DEFAULT_COMMONS_FEED_FILTERS, categoryId: 'libertarianism', tags: ['libertarian', 'right'] },
      now
    );
    expect(list.map((b) => b.eventId)).toEqual(['both']);
  });

  it('matches region ancestry and drops other regions', () => {
    const list = filterCommonsBroadcasts(
      [
        row({ eventId: 'bay', regionCode: 'us-ca-bayarea' }),
        row({ eventId: 'ca', regionCode: 'us-ca' }),
        row({ eventId: 'ny', regionCode: 'us-ny-newyork' }),
        row({ eventId: 'none' }),
      ],
      { ...DEFAULT_COMMONS_FEED_FILTERS, regionCode: 'us-ca' },
      now
    );
    expect(list.map((b) => b.eventId).sort()).toEqual(['bay', 'ca']);
  });

  it('combines tags AND region', () => {
    const list = filterCommonsBroadcasts(
      [
        row({ eventId: 'hit', tags: ['neo'], regionCode: 'us-ca-bayarea' }),
        row({ eventId: 'wrong-tag', tags: ['dao'], regionCode: 'us-ca-bayarea' }),
        row({ eventId: 'wrong-region', tags: ['neo'], regionCode: 'us-ny-newyork' }),
      ],
      { ...DEFAULT_COMMONS_FEED_FILTERS, tags: ['neo'], regionCode: 'us-ca' },
      now
    );
    expect(list.map((b) => b.eventId)).toEqual(['hit']);
  });

  it('combines tags AND subject AND audience', () => {
    const list = filterCommonsBroadcasts(
      [
        row({ eventId: 'hit', subject: 'user', tags: ['left', 'right'], audience: 'new_user' }),
        row({ eventId: 'one-tag', subject: 'user', tags: ['left'], audience: 'new_user' }),
        row({ eventId: 'wrong-audience', subject: 'user', tags: ['left', 'right'], audience: 'active_user' }),
        row({ eventId: 'squad', subject: 'squad', subjectId: 'g1', tags: ['left', 'right'] }),
      ],
      {
        ...DEFAULT_COMMONS_FEED_FILTERS,
        tags: ['left', 'right'],
        subjectFilter: 'users',
        audienceFilter: 'new_user',
      },
      now
    );
    expect(list.map((b) => b.eventId)).toEqual(['hit']);
  });
});

describe('sortCommonsBroadcasts', () => {
  it('sorts newest created_at first', () => {
    const sorted = sortCommonsBroadcasts([
      row({ eventId: 'old', createdAt: 1 }),
      row({ eventId: 'new', createdAt: 99 }),
    ]);
    expect(sorted.map((b) => b.eventId)).toEqual(['new', 'old']);
  });
});

describe('prepareCommonsFeed', () => {
  it('keeps distinct slots for the same squad author', () => {
    const list = prepareCommonsFeed(
      [
        row({
          eventId: 'g',
          subject: 'squad',
          subjectId: 'gid',
          slot: 'general',
          authorNpub: 'npub1squad',
          createdAt: 1,
        }),
        row({
          eventId: 'r',
          subject: 'squad',
          subjectId: 'gid',
          slot: 'recruiting',
          authorNpub: 'npub1squad',
          createdAt: 2,
        }),
      ],
      DEFAULT_COMMONS_FEED_FILTERS
    );
    expect(list.map((b) => b.eventId).sort()).toEqual(['g', 'r']);
  });

  it('dedupes by author subject keeping newest', () => {
    const list = prepareCommonsFeed(
      [
        row({ eventId: 'old', createdAt: 1 }),
        row({ eventId: 'new', createdAt: 50 }),
      ],
      DEFAULT_COMMONS_FEED_FILTERS
    );
    expect(list).toHaveLength(1);
    expect(list[0].eventId).toBe('new');
  });

  it('excludes hidden broadcast ids', () => {
    const list = prepareCommonsFeed(
      [row({ eventId: 'a', authorNpub: 'npub1a' }), row({ eventId: 'b', authorNpub: 'npub1b' })],
      DEFAULT_COMMONS_FEED_FILTERS,
      new Set(['a'])
    );
    expect(list.map((b) => b.eventId)).toEqual(['b']);
  });
});
