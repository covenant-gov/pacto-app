import { describe, expect, it } from 'vitest';
import vectors from './tag-normalize-vectors.json';
import {
  COMMONS_MAX_AUTHOR_TAGS,
  normalizeCommonsTag,
  normalizeCommonsTags,
  normalizeSquadBroadcastTags,
  isReservedCommonsTag,
} from './tags';

describe('normalizeCommonsTag', () => {
  it('matches shared NFKC vectors', () => {
    for (const row of vectors) {
      expect(normalizeCommonsTag(row.input), row.input).toBe(row.output);
    }
  });
});

describe('normalizeCommonsTags', () => {
  it('accepts 1 and 5 unique author tags', () => {
    expect(normalizeCommonsTags(['neo'])).toEqual(['neo']);
    expect(normalizeCommonsTags(['a', 'b', 'c', 'd', 'e'])).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(COMMONS_MAX_AUTHOR_TAGS).toBe(5);
  });

  it('rejects 0 and 6 author tags', () => {
    expect(normalizeCommonsTags([])).toBeNull();
    expect(normalizeCommonsTags(['a', 'b', 'c', 'd', 'e', 'f'])).toBeNull();
  });

  it('dedupes within the cap', () => {
    expect(normalizeCommonsTags(['#neo', 'NEO', 'dao'])).toEqual(['neo', 'dao']);
  });

  it('rejects the reserved #new tag from author input', () => {
    expect(normalizeCommonsTags(['new'])).toBeNull();
    expect(normalizeCommonsTags(['neo', '#NEW'])).toBeNull();
  });
});

describe('normalizeSquadBroadcastTags', () => {
  it('uses the same 1–5 rule as personal broadcasts', () => {
    expect(normalizeSquadBroadcastTags(['neo'])).toEqual(['neo']);
    expect(normalizeSquadBroadcastTags(['neo', 'dao'])).toEqual(['neo', 'dao']);
    expect(normalizeSquadBroadcastTags(['a', 'b', 'c', 'd', 'e'])).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(normalizeSquadBroadcastTags([])).toBeNull();
    expect(normalizeSquadBroadcastTags(['a', 'b', 'c', 'd', 'e', 'f'])).toBeNull();
    expect(normalizeSquadBroadcastTags(['#Neo', 'NEO', 'dao', 'art'])).toEqual(['neo', 'dao', 'art']);
  });
});

describe('isReservedCommonsTag', () => {
  it('flags #new only', () => {
    expect(isReservedCommonsTag('new')).toBe(true);
    expect(isReservedCommonsTag('#New')).toBe(true);
    expect(isReservedCommonsTag('neo')).toBe(false);
  });
});
