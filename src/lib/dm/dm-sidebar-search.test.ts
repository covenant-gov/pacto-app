import { describe, expect, it } from 'vitest';
import { collectDmSearchHits, matchesDmSearch } from './dm-sidebar-search';

describe('matchesDmSearch', () => {
  const alice = {
    npub: 'npub1alicexxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    shownName: 'Alice Rivera',
    nickname: 'Al',
  };

  it('matches an empty query', () => {
    expect(matchesDmSearch(alice, '  ')).toBe(true);
  });

  it('matches shown name, nickname, and npub', () => {
    expect(matchesDmSearch(alice, 'rivera')).toBe(true);
    expect(matchesDmSearch(alice, 'AL')).toBe(true);
    expect(matchesDmSearch(alice, 'npub1alice')).toBe(true);
  });

  it('matches nickname even when shown name is a chain username', () => {
    expect(
      matchesDmSearch(
        { npub: 'npub1bob', shownName: 'bob.pacto', nickname: 'Bobby' },
        'bobby',
      ),
    ).toBe(true);
  });

  it('does not match unrelated text', () => {
    expect(matchesDmSearch(alice, 'carol')).toBe(false);
  });

  it('reports the bucket of a nickname hit', () => {
    const hits = collectDmSearchHits(
      [
        { category: 'pinned', entries: [{ npub: 'npub1alice' }] },
        { category: 'friends', entries: [{ npub: 'npub1bob' }] },
        { category: 'requests', entries: [{ npub: 'npub1carol' }] },
      ],
      'bobby',
      (entry) =>
        entry.npub === 'npub1bob'
          ? { npub: entry.npub, shownName: 'bob.pacto', nickname: 'Bobby' }
          : { npub: entry.npub, shownName: entry.npub, nickname: '' },
    );
    expect(hits).toEqual([{ entry: { npub: 'npub1bob' }, category: 'friends' }]);
  });
});
