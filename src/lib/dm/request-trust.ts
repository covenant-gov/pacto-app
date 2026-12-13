export type RequestTrustTier = 'known' | 'unknown' | 'spam';

export const BURST_WINDOW_SECS = 120;
export const BURST_INBOUND_MIN = 3;

export type RequestTrustSignals = {
  sharesSquad: boolean;
  verifiedUsername: boolean;
  messagedBefore: boolean;
  noProfile: boolean;
  burst: boolean;
  linkInFirst: boolean;
  identicalText: boolean;
};

export function normalizeFirstText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function firstMessageHasLink(text: string): boolean {
  return /https?:\/\//i.test(text);
}

export function burstFromInboundCount(count: number): boolean {
  return count >= BURST_INBOUND_MIN;
}

/** True when this normalized first-inbound text matches at least one other current request. Empty never matches. */
export function identicalFirstText(
  normalized: string,
  otherNormalized: readonly string[],
): boolean {
  if (!normalized) return false;
  return otherNormalized.some((other) => other === normalized);
}

/** Known always wins. Else any spam heuristic → spam. Else unknown. */
export function tierForRequest(_npub: string, signals: RequestTrustSignals): RequestTrustTier {
  if (signals.sharesSquad || signals.verifiedUsername || signals.messagedBefore) {
    return 'known';
  }
  if (signals.noProfile || signals.burst || signals.linkInFirst || signals.identicalText) {
    return 'spam';
  }
  return 'unknown';
}

export function parseRequestTrustTier(value: string | null | undefined): RequestTrustTier {
  if (value === 'known' || value === 'spam') return value;
  return 'unknown';
}
