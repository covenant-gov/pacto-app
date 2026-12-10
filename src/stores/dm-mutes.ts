import { derived, get, writable } from 'svelte/store';
import {
  clearDmChatMute,
  listDmChatMutes,
  setDmChatMute,
} from '../lib/api/dm-mutes';

export type DmMuteDuration = '1h' | '8h' | '1w' | 'forever';

/** Per-chat mute: missing = not muted; `null` mutedUntil = until unmute. */
export const dmMutesByChatId = writable<Record<string, number | null>>({});

const DURATION_SECS: Record<Exclude<DmMuteDuration, 'forever'>, number> = {
  '1h': 3600,
  '8h': 8 * 3600,
  '1w': 7 * 24 * 3600,
};

export function muteUntilForDuration(
  duration: DmMuteDuration,
  nowSecs = Math.floor(Date.now() / 1000),
): number | null {
  if (duration === 'forever') return null;
  return nowSecs + DURATION_SECS[duration];
}

export function isMuteActive(
  mutedUntil: number | null | undefined,
  nowSecs = Math.floor(Date.now() / 1000),
): boolean {
  if (mutedUntil === undefined) return false;
  if (mutedUntil === null) return true;
  return mutedUntil > nowSecs;
}

export function durationMatchingMute(
  mutedUntil: number | null | undefined,
  nowSecs = Math.floor(Date.now() / 1000),
): DmMuteDuration | null {
  if (!isMuteActive(mutedUntil, nowSecs)) return null;
  if (mutedUntil === null || mutedUntil === undefined) return 'forever';
  const remaining = mutedUntil - nowSecs;
  // Match the nearest configured duration bucket (±2 minutes).
  for (const [key, secs] of Object.entries(DURATION_SECS) as [Exclude<DmMuteDuration, 'forever'>, number][]) {
    if (Math.abs(remaining - secs) <= 120) return key;
  }
  return 'forever';
}

export function hydrateDmMutes(
  rows: readonly { chatId?: string; mutedUntil?: number | null }[],
): void {
  const now = Math.floor(Date.now() / 1000);
  const next: Record<string, number | null> = {};
  for (const row of rows) {
    const id = row.chatId?.trim();
    if (!id) continue;
    const until = row.mutedUntil === undefined ? null : row.mutedUntil;
    if (!isMuteActive(until, now)) continue;
    next[id] = until;
  }
  dmMutesByChatId.set(next);
}

export function pruneExpiredDmMutes(nowSecs = Math.floor(Date.now() / 1000)): string[] {
  const expired: string[] = [];
  dmMutesByChatId.update((m) => {
    let changed = false;
    const next = { ...m };
    for (const [id, until] of Object.entries(next)) {
      if (!isMuteActive(until, nowSecs)) {
        delete next[id];
        expired.push(id);
        changed = true;
      }
    }
    return changed ? next : m;
  });
  return expired;
}

export function isDmMuted(chatId: string, nowSecs = Math.floor(Date.now() / 1000)): boolean {
  return isMuteActive(get(dmMutesByChatId)[chatId], nowSecs);
}

export const dmMutedChatIds = derived(dmMutesByChatId, ($m) => {
  const now = Math.floor(Date.now() / 1000);
  return new Set(
    Object.entries($m)
      .filter(([, until]) => isMuteActive(until, now))
      .map(([id]) => id),
  );
});

/** Toggle: selecting the same active duration clears; otherwise sets. */
export async function toggleDmMute(
  chatId: string,
  duration: DmMuteDuration,
): Promise<void> {
  const id = chatId.trim();
  if (!id) return;
  pruneExpiredDmMutes();
  const current = get(dmMutesByChatId)[id];
  const active = durationMatchingMute(current);
  if (active === duration) {
    await clearDmChatMute(id);
    dmMutesByChatId.update((m) => {
      if (!(id in m)) return m;
      const next = { ...m };
      delete next[id];
      return next;
    });
    return;
  }
  const until = muteUntilForDuration(duration);
  await setDmChatMute(id, until);
  dmMutesByChatId.update((m) => ({ ...m, [id]: until }));
}

export async function clearDmMute(chatId: string): Promise<void> {
  const id = chatId.trim();
  if (!id) return;
  await clearDmChatMute(id);
  dmMutesByChatId.update((m) => {
    if (!(id in m)) return m;
    const next = { ...m };
    delete next[id];
    return next;
  });
}

export async function refreshDmMutesFromBackend(): Promise<void> {
  const rows = await listDmChatMutes();
  hydrateDmMutes(rows);
}

export function resetDmMutes(): void {
  dmMutesByChatId.set({});
}
