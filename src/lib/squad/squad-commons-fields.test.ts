import { describe, expect, it } from 'vitest';
import { resolveSquadCommonsOnCreate, validateCommonsOnCreateTags } from './squad-commons-fields';

describe('resolveSquadCommonsOnCreate', () => {
  it('strips tags when Commons is off', () => {
    expect(resolveSquadCommonsOnCreate('private', ['neo', 'dao', 'art'])).toEqual({
      visibility: 'private',
    });
  });

  it('enables Commons without tags when none provided', () => {
    expect(resolveSquadCommonsOnCreate('public', [])).toEqual({ visibility: 'public' });
  });

  it('keeps 1–5 normalized tags', () => {
    expect(resolveSquadCommonsOnCreate('public', ['#Neo', 'dao', 'art'])).toEqual({
      visibility: 'public',
      commonsTags: ['neo', 'dao', 'art'],
    });
    expect(resolveSquadCommonsOnCreate('public', ['neo', 'dao'])).toEqual({
      visibility: 'public',
      commonsTags: ['neo', 'dao'],
    });
  });

  it('drops invalid tag sets', () => {
    expect(resolveSquadCommonsOnCreate('public', ['a', 'b', 'c', 'd', 'e', 'f'])).toEqual({
      visibility: 'public',
    });
  });
});

describe('validateCommonsOnCreateTags', () => {
  it('requires 1–5 tags', () => {
    expect(validateCommonsOnCreateTags([])).toMatch(/1–5/);
    expect(validateCommonsOnCreateTags(['a', 'b', 'c', 'd', 'e', 'f'])).toMatch(/1–5/);
    expect(validateCommonsOnCreateTags(['neo', 'dao'])).toBeNull();
    expect(validateCommonsOnCreateTags(['neo', 'dao', 'art'])).toBeNull();
  });
});
