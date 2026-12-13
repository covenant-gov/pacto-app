import { derived, get, writable } from 'svelte/store';
import {
  clearDmChatMute,
  listDmChatMutes,
  setDmChatMute,
} from '../lib/api/dm-mutes';

export type DmMuteDuration = '1h' | '8h' | '1w' | 'forever';

export type DmMuteState = {
  until: number | null;
  /** Null on rows written before duration was stored. */
  duration: DmMuteDuration | null;
};

/** Per-chat mute: missing = not muted. `until: null` is until unmute. */
export const dmMutesByChatId = writable<Record<string, DmMuteState>>({});

const DURATION_SECS: Record<Exclude<DmMuteDuration, 'forever'>, number> = {
  '1h': 3600,
  '8h': 8 * 3600,
  '1w': 7 * 24 * 3600,
};

const DURATIONS: readonly DmMuteDuration[] = ['1h', '8h', '1w', 'forever'];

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

export function parseStoredMuteDuration(value: string | null | undefined): DmMuteDuration | null {
  if (value && (DURATIONS as readonly string[]).includes(value)) return value as DmMuteDuration;
  return null;
}

/** Menu check for an active mute. Uses the stored choice, not remaining time. */
export function durationMatchingMute(
  state: DmMuteState | undefined,
  nowSecs = Math.floor(Date.now() / 1000),
): DmMuteDuration | null {
  if (!state || !isMuteActive(state.until, nowSecs)) return null;
  if (state.duration) return state.duration;
  if (state.until === null) return 'forever';
  return null;
}

export function hydrateDmMutes(
  rows: readonly { chatId?: string; mutedUntil?: number | null; duration?: string | null }[],
): void {
  const now = Math.floor(Date.now() / 1000);
  const next: Record<string, DmMuteState> = {};
  for (const row of rows) {
    const id = row.chatId?.trim();
    if (!id) continue;
    const until = row.mutedUntil === undefined ? null : row.mutedUntil;
    if (!isMuteActive(until, now)) continue;
    next[id] = { until, duration: parseStoredMuteDuration(row.duration) };
  }
  dmMutesByChatId.set(next);
}

export function pruneExpiredDmMutes(nowSecs = Math.floor(Date.now() / 1000)): string[] {
  const expired: string[] = [];
  dmMutesByChatId.update((m) => {
    let changed = false;
    const next = { ...m };
    for (const [id, state] of Object.entries(next)) {
      if (!isMuteActive(state.until, nowSecs)) {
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
  return isMuteActive(get(dmMutesByChatId)[chatId]?.until, nowSecs);
}

export const dmMutedChatIds = derived(dmMutesByChatId, ($m) => {
  const now = Math.floor(Date.now() / 1000);
  return new Set(
    Object.entries($m)
      .filter(([, state]) => isMuteActive(state.until, now))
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
  await setDmChatMute(id, until, duration);
  dmMutesByChatId.update((m) => ({ ...m, [id]: { until, duration } }));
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
