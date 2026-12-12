import { describe, expect, it } from 'vitest';
import { allSelected, nextSelectedSet, someSelected, toggleSelected } from './request-inbox';

describe('request inbox selection', () => {
  it('selects and clears all in a tier', () => {
    const known = ['a', 'b'];
    const selected = nextSelectedSet(new Set(), known, true);
    expect(allSelected(selected, known)).toBe(true);
    expect(someSelected(selected, known)).toBe(true);
    const cleared = nextSelectedSet(selected, known, false);
    expect(allSelected(cleared, known)).toBe(false);
    expect(cleared.size).toBe(0);
  });

  it('toggles one npub without touching other tiers', () => {
    const start = new Set(['a']);
    const added = toggleSelected(start, 'b');
    expect([...added].sort()).toEqual(['a', 'b']);
    const removed = toggleSelected(added, 'a');
    expect([...removed]).toEqual(['b']);
  });
});
