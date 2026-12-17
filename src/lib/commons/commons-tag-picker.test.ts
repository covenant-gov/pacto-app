import { describe, expect, it } from 'vitest';
import {
  buildCommonsTagPickerSuggestions,
  commonsTagPickerChoices,
  commonsTagPickerShowsInvalid,
} from './commons-tag-picker';

describe('buildCommonsTagPickerSuggestions', () => {
  it('keeps followed order and drops muted tags', () => {
    const { followed, heating } = buildCommonsTagPickerSuggestions({
      followed: ['alpha', 'muted_one', 'beta'],
      trending: ['gamma'],
      muted: ['muted_one'],
      query: '',
    });
    expect(followed).toEqual(['alpha', 'beta']);
    expect(heating).toEqual(['gamma']);
  });

  it('limits heating up to trending tags that are not followed, muted, or reserved', () => {
    const { followed, heating } = buildCommonsTagPickerSuggestions({
      followed: ['alpha'],
      trending: ['alpha', 'muted_one', 'new', '#new', 'gamma'],
      muted: ['muted_one'],
      query: '',
    });
    expect(followed).toEqual(['alpha']);
    expect(heating).toEqual(['gamma']);
  });

  it('filters both lists by the query and ignores a leading hash', () => {
    const { followed, heating } = buildCommonsTagPickerSuggestions({
      followed: ['mutual_aid', 'housing'],
      trending: ['mutual', 'crypto'],
      muted: [],
      query: '#mut',
    });
    expect(followed).toEqual(['mutual_aid']);
    expect(heating).toEqual(['mutual']);
  });

  it('does not invent tags outside followed and trending', () => {
    const { followed, heating } = buildCommonsTagPickerSuggestions({
      followed: [],
      trending: [],
      muted: [],
      query: 'mutual_aid',
    });
    expect(followed).toEqual([]);
    expect(heating).toEqual([]);
  });
});

describe('commonsTagPickerShowsInvalid', () => {
  it('treats a bare hash as an empty search', () => {
    expect(
      commonsTagPickerShowsInvalid({
        query: '#',
        normalized: null,
        reserved: false,
        matchCount: 2,
      })
    ).toBe(false);
    expect(
      commonsTagPickerShowsInvalid({
        query: ' # ',
        normalized: null,
        reserved: false,
        matchCount: 0,
      })
    ).toBe(false);
  });

  it('stays quiet while a suggestion matches', () => {
    expect(
      commonsTagPickerShowsInvalid({
        query: 'new',
        normalized: 'new',
        reserved: true,
        matchCount: 1,
      })
    ).toBe(false);
  });

  it('flags a reserved or illegal slug when nothing matches', () => {
    expect(
      commonsTagPickerShowsInvalid({
        query: '#new',
        normalized: 'new',
        reserved: true,
        matchCount: 0,
      })
    ).toBe(true);
    expect(
      commonsTagPickerShowsInvalid({
        query: 'foo bar',
        normalized: null,
        reserved: false,
        matchCount: 0,
      })
    ).toBe(true);
  });

  it('does not flag a usable custom slug', () => {
    expect(
      commonsTagPickerShowsInvalid({
        query: 'mutual',
        normalized: 'mutual',
        reserved: false,
        matchCount: 0,
      })
    ).toBe(false);
  });
});

describe('commonsTagPickerChoices', () => {
  it('orders a custom slug, then followed, then heating up', () => {
    expect(
      commonsTagPickerChoices({
        customSlug: 'mutual',
        followed: ['housing'],
        heating: ['crypto'],
      })
    ).toEqual([
      { kind: 'custom', slug: 'mutual' },
      { kind: 'tag', slug: 'housing' },
      { kind: 'tag', slug: 'crypto' },
    ]);
  });

  it('skips a missing custom slug', () => {
    expect(
      commonsTagPickerChoices({
        customSlug: null,
        followed: [],
        heating: ['crypto'],
      })
    ).toEqual([{ kind: 'tag', slug: 'crypto' }]);
  });
});
