import { get } from 'svelte/store';
import {
  listDmRequestClassifyInputs,
  purgeStaleSpamDmRequests,
  setDmRequestTiers,
  type DmRequestClassifyInputDto,
} from '../api/nostr';
import {
  burstFromInboundCount,
  firstMessageHasLink,
  identicalFirstText,
  normalizeFirstText,
  parseRequestTrustTier,
  tierForRequest,
} from './request-trust';
import { deleteDmChat, dmRequestMetaByNpub } from '../../stores/dm';
import { mergeUnreadCounts } from '../../stores/unread';
import { peerUsernameClaims } from '../../stores/peer-username';

const CLASSIFY_DEBOUNCE_MS = 250;
const PURGE_INTERVAL_MS = 24 * 60 * 60 * 1000;

let classifyTimer: ReturnType<typeof setTimeout> | null = null;
let classifyInFlight = false;
let classifyAgain = false;
let lastPurgeAt = 0;
let purgeTimer: ReturnType<typeof setInterval> | null = null;

function verifiedFromSession(npub: string): boolean {
  const name = get(peerUsernameClaims)[npub]?.name;
  return typeof name === 'string' && name.trim().length > 0;
}

export function tiersFromClassifyInputs(
  rows: readonly DmRequestClassifyInputDto[],
): {
  peerNpub: string;
  tier: string;
  verifiedUsername: boolean;
  firstSeenAt: number;
  sharesSquad: boolean;
}[] {
  const normalized = rows.map((row) => normalizeFirstText(row.firstInboundText ?? ''));
  return rows.map((row, index) => {
    const others = normalized.filter((_, i) => i !== index);
    const verifiedUsername = row.verifiedUsername || verifiedFromSession(row.peerNpub);
    const sharesSquad = !!row.sharesSquad;
    const tier = tierForRequest(row.peerNpub, {
      sharesSquad,
      verifiedUsername,
      messagedBefore: row.messagedBefore,
      noProfile: row.noProfile,
      burst: burstFromInboundCount(row.inboundInBurstWindow),
      linkInFirst: firstMessageHasLink(row.firstInboundText ?? ''),
      identicalText: identicalFirstText(normalized[index] ?? '', others),
    });
    return {
      peerNpub: row.peerNpub,
      tier,
      verifiedUsername,
      firstSeenAt: row.firstSeenAt,
      sharesSquad,
    };
  });
}

async function classifyNow(): Promise<void> {
  if (classifyInFlight) {
    classifyAgain = true;
    return;
  }
  classifyInFlight = true;
  try {
    const rows = await listDmRequestClassifyInputs();
    const next = tiersFromClassifyInputs(rows);
    if (next.length > 0) {
      await setDmRequestTiers(next);
    }
    const byNpub: Record<string, {
      firstSeenAt: number;
      tier: ReturnType<typeof parseRequestTrustTier>;
      verifiedUsername: boolean;
      sharesSquad: boolean;
    }> = {};
    for (const row of next) {
      byNpub[row.peerNpub] = {
        firstSeenAt: row.firstSeenAt,
        tier: parseRequestTrustTier(row.tier),
        verifiedUsername: row.verifiedUsername,
        sharesSquad: row.sharesSquad,
      };
    }
    dmRequestMetaByNpub.set(byNpub);
  } catch {
    // Classify is best-effort; the next signal change retries.
  } finally {
    classifyInFlight = false;
    if (classifyAgain) {
      classifyAgain = false;
      scheduleRequestTierClassify();
    }
  }
}

export function scheduleRequestTierClassify(): void {
  if (classifyTimer) clearTimeout(classifyTimer);
  classifyTimer = setTimeout(() => {
    classifyTimer = null;
    void classifyNow();
  }, CLASSIFY_DEBOUNCE_MS);
}

export async function applyPurgedSpamNpubs(npubs: readonly string[]): Promise<void> {
  for (const npub of npubs) {
    if (!npub) continue;
    deleteDmChat(npub);
    mergeUnreadCounts({ [npub]: 0 });
  }
}

export async function runSpamRequestPurge(): Promise<void> {
  try {
    const npubs = await purgeStaleSpamDmRequests();
    lastPurgeAt = Date.now();
    await applyPurgedSpamNpubs(npubs);
  } catch {
    // Purge retries on the next login or daily tick.
  }
}

export function startSpamRequestPurgeJob(): void {
  const due = lastPurgeAt === 0 || Date.now() - lastPurgeAt >= PURGE_INTERVAL_MS;
  if (due) void runSpamRequestPurge();
  if (purgeTimer) return;
  purgeTimer = setInterval(() => {
    void runSpamRequestPurge();
  }, PURGE_INTERVAL_MS);
}

export function stopSpamRequestPurgeJob(): void {
  if (purgeTimer) {
    clearInterval(purgeTimer);
    purgeTimer = null;
  }
  lastPurgeAt = 0;
}
