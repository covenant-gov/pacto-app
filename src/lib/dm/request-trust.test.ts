import { describe, expect, it } from 'vitest';
import {
  burstFromInboundCount,
  firstMessageHasLink,
  identicalFirstText,
  normalizeFirstText,
  parseRequestTrustTier,
  tierForRequest,
  type RequestTrustSignals,
} from './request-trust';

const none: RequestTrustSignals = {
  sharesSquad: false,
  verifiedUsername: false,
  messagedBefore: false,
  noProfile: false,
  burst: false,
  linkInFirst: false,
  identicalText: false,
};

describe('tierForRequest', () => {
  it('is known when the peer shares a squad', () => {
    expect(tierForRequest('npub1a', { ...none, sharesSquad: true })).toBe('known');
  });

  it('is known when the peer has a verified username', () => {
    expect(tierForRequest('npub1a', { ...none, verifiedUsername: true })).toBe('known');
  });

  it('is known when I messaged them before, including after delete', () => {
    expect(tierForRequest('npub1a', { ...none, messagedBefore: true })).toBe('known');
  });

  it('Known beats spam heuristics', () => {
    expect(
      tierForRequest('npub1a', {
        ...none,
        sharesSquad: true,
        noProfile: true,
        burst: true,
        linkInFirst: true,
        identicalText: true,
      }),
    ).toBe('known');
  });

  it('is spam when there is no profile', () => {
    expect(tierForRequest('npub1a', { ...none, noProfile: true })).toBe('spam');
  });

  it('is spam on a burst of first messages', () => {
    expect(tierForRequest('npub1a', { ...none, burst: true })).toBe('spam');
  });

  it('is spam when the first message contains a link', () => {
    expect(tierForRequest('npub1a', { ...none, linkInFirst: true })).toBe('spam');
  });

  it('is spam when the first message matches another request', () => {
    expect(tierForRequest('npub1a', { ...none, identicalText: true })).toBe('spam');
  });

  it('is unknown when no Known or spam signals fire', () => {
    expect(tierForRequest('npub1a', none)).toBe('unknown');
  });
});

describe('signal helpers', () => {
  it('detects http and https links in the first message', () => {
    expect(firstMessageHasLink('see https://example.com')).toBe(true);
    expect(firstMessageHasLink('see http://example.com')).toBe(true);
    expect(firstMessageHasLink('no link here')).toBe(false);
  });

  it('treats three inbound messages as a burst', () => {
    expect(burstFromInboundCount(2)).toBe(false);
    expect(burstFromInboundCount(3)).toBe(true);
  });

  it('matches identical normalized first text across senders', () => {
    const mine = normalizeFirstText('  Hello   WORLD ');
    expect(identicalFirstText(mine, [normalizeFirstText('hello world')])).toBe(true);
    expect(identicalFirstText(mine, [normalizeFirstText('other')])).toBe(false);
    expect(identicalFirstText('', [''])).toBe(false);
  });

  it('parses stored tiers', () => {
    expect(parseRequestTrustTier('known')).toBe('known');
    expect(parseRequestTrustTier('spam')).toBe('spam');
    expect(parseRequestTrustTier('nope')).toBe('unknown');
  });
});
