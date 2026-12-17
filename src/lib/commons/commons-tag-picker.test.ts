import { describe, expect, it } from 'vitest';
import { buildCommonsTagPickerSuggestions } from './commons-tag-picker';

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
