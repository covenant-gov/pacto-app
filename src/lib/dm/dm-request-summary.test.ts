import { describe, expect, it } from 'vitest';
import { dmRequestSummary, partitionRequestsByTier } from './dm-request-summary';

describe('partitionRequestsByTier', () => {
  it('treats missing meta as unknown', () => {
    const rows = [{ npub: 'a' }, { npub: 'b' }, { npub: 'c' }];
    const buckets = partitionRequestsByTier(rows, {
      a: { tier: 'known' },
      b: { tier: 'spam' },
    });
    expect(buckets.known.map((r) => r.npub)).toEqual(['a']);
    expect(buckets.unknown.map((r) => r.npub)).toEqual(['c']);
    expect(buckets.spam.map((r) => r.npub)).toEqual(['b']);
  });
});

describe('dmRequestSummary', () => {
  it('counts invites plus Known for the muted badge and ignores unknown/spam there', () => {
    const summary = dmRequestSummary(
      2,
      [{ npub: 'k' }, { npub: 'u' }, { npub: 's' }],
      {
        k: { tier: 'known' },
        u: { tier: 'unknown' },
        s: { tier: 'spam' },
      },
    );
    expect(summary).toEqual({
      invites: 2,
      known: 1,
      unknown: 1,
      spam: 1,
      mutedBadge: 3,
    });
  });
});
