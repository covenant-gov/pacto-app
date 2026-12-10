import { describe, expect, it } from 'vitest';
import { tiersFromClassifyInputs } from './apply-request-tiers';
import type { DmRequestClassifyInputDto } from '../api/nostr';

function row(overrides: Partial<DmRequestClassifyInputDto> = {}): DmRequestClassifyInputDto {
  return {
    peerNpub: 'npub1a',
    firstSeenAt: 1,
    tier: 'unknown',
    firstInboundText: 'hello',
    inboundInBurstWindow: 1,
    noProfile: false,
    sharesSquad: false,
    messagedBefore: false,
    verifiedUsername: false,
    ...overrides,
  };
}

describe('tiersFromClassifyInputs', () => {
  it('marks identical first texts as spam unless Known', () => {
    const out = tiersFromClassifyInputs([
      row({ peerNpub: 'npub1a', firstInboundText: 'Buy now' }),
      row({ peerNpub: 'npub1b', firstInboundText: 'buy now' }),
    ]);
    expect(out.map((r) => r.tier)).toEqual(['spam', 'spam']);
  });

  it('keeps a shared-squad peer Known despite identical spam copy', () => {
    const out = tiersFromClassifyInputs([
      row({ peerNpub: 'npub1a', firstInboundText: 'Buy now', sharesSquad: true }),
      row({ peerNpub: 'npub1b', firstInboundText: 'Buy now' }),
    ]);
    expect(out.find((r) => r.peerNpub === 'npub1a')?.tier).toBe('known');
    expect(out.find((r) => r.peerNpub === 'npub1a')?.sharesSquad).toBe(true);
    expect(out.find((r) => r.peerNpub === 'npub1b')?.tier).toBe('spam');
  });
});
