import { describe, expect, it } from 'vitest';
import { buildCommonsTagBar, COMMONS_TAG_BAR_CAP } from './commons-tag-bar';
import type { CommonsBroadcastDto } from './types';

const now = 1_700_000_000;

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
    tags: [],
    createdAt: now,
    ...overrides,
  };
}

describe('buildCommonsTagBar', () => {
  it('orders followed, then trending, then live, and keeps the followed flag', () => {
    const items = buildCommonsTagBar({
      followed: ['alpha', 'beta'],
      trending: ['beta', 'gamma'],
      broadcasts: [row({ eventId: '1', tags: ['gamma', 'delta'] })],
      muted: [],
      nowSecs: now,
    });
    expect(items).toEqual([
      { slug: 'alpha', followed: true },
      { slug: 'beta', followed: true },
      { slug: 'gamma', followed: false },
      { slug: 'delta', followed: false },
    ]);
  });

  it('keeps the first occurrence when a tag is also trending or live', () => {
    const items = buildCommonsTagBar({
      followed: ['anarchism'],
      trending: ['anarchism', 'crypto'],
      broadcasts: [row({ eventId: '1', tags: ['anarchism', 'crypto'] })],
      muted: [],
      nowSecs: now,
    });
    expect(items).toEqual([
      { slug: 'anarchism', followed: true },
      { slug: 'crypto', followed: false },
    ]);
  });

  it('drops muted, reserved, and unnormalizable slugs', () => {
    const items = buildCommonsTagBar({
      followed: ['Neo', '#new', '!!!', 'kept'],
      trending: ['muted_one'],
      broadcasts: [row({ eventId: '1', tags: ['new', 'ok'] })],
      muted: ['neo', 'MUTED_ONE'],
      nowSecs: now,
    });
    expect(items.map((item) => item.slug)).toEqual(['kept', 'ok']);
  });

  it('ignores inactive broadcasts', () => {
    const items = buildCommonsTagBar({
      followed: [],
      trending: [],
      broadcasts: [
        row({ eventId: 'live', tags: ['live'], expiresAt: now + 10 }),
        row({ eventId: 'old', tags: ['gone'], expiresAt: now - 1 }),
      ],
      muted: [],
      nowSecs: now,
    });
    expect(items.map((item) => item.slug)).toEqual(['live']);
  });

  it('sorts live tags by count, then newest, then slug', () => {
    const items = buildCommonsTagBar({
      followed: [],
      trending: [],
      broadcasts: [
        row({ eventId: 'a1', tags: ['few', 'many'], createdAt: 10 }),
        row({ eventId: 'a2', tags: ['many', 'zeta'], createdAt: 20 }),
        row({ eventId: 'a3', tags: ['alpha'], createdAt: 20 }),
        row({ eventId: 'a4', tags: ['few', 'zeta'], createdAt: 5 }),
      ],
      muted: [],
      nowSecs: now,
    });
    expect(items.map((item) => item.slug)).toEqual(['many', 'zeta', 'few', 'alpha']);
  });

  it('caps the bar at 40 after muting', () => {
    const followed = Array.from({ length: COMMONS_TAG_BAR_CAP + 5 }, (_, i) => `t${i}`);
    const items = buildCommonsTagBar({
      followed,
      trending: ['extra'],
      broadcasts: [],
      muted: ['t0'],
      nowSecs: now,
    });
    expect(items).toHaveLength(COMMONS_TAG_BAR_CAP);
    expect(items[0]).toEqual({ slug: 't1', followed: true });
    expect(items.at(-1)?.slug).toBe(`t${COMMONS_TAG_BAR_CAP}`);
    expect(items.some((item) => item.slug === 'extra')).toBe(false);
  });
});
