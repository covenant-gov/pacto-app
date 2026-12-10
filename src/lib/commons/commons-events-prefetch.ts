import { writable, get } from 'svelte/store';
import {
  fetchCommonsPublicEvents,
  listCachedCommonsPublicEvents,
  type CommonsPublicEventDto,
} from '../api/commons-events';
import { getInvokeErrorMessage } from '../utils/tauri-errors';
import { t } from 'svelte-i18n';

export const commonsPublicEvents = writable<CommonsPublicEventDto[]>([]);
export const commonsEventsSyncing = writable(false);
export const commonsEventsError = writable<string | null>(null);

let lastLiveChangeAt = 0;

export function getLastCommonsEventsLiveChangeAt(): number {
  return lastLiveChangeAt;
}

export function noteCommonsEventsLiveChange(): void {
  lastLiveChangeAt = Date.now();
}

export async function refreshCommonsPublicEvents(options: { silent?: boolean } = {}): Promise<void> {
  if (!options.silent) commonsEventsSyncing.set(true);
  commonsEventsError.set(null);
  try {
    let list: CommonsPublicEventDto[] = [];
    try {
      list = await fetchCommonsPublicEvents(100);
    } catch {
      list = await listCachedCommonsPublicEvents(100);
    }
    commonsPublicEvents.set(list);
    noteCommonsEventsLiveChange();
  } catch (e: unknown) {
    commonsEventsError.set(
      getInvokeErrorMessage(e, get(t)('commons.errors.loadEventsFailed'))
    );
  } finally {
    commonsEventsSyncing.set(false);
  }
}

export function resetCommonsPublicEventsState(): void {
  commonsPublicEvents.set([]);
  commonsEventsSyncing.set(false);
  commonsEventsError.set(null);
  lastLiveChangeAt = 0;
}

const LIVE_CHANGE_DEBOUNCE_MS = 400;
let liveChangeDebounceTimer: ReturnType<typeof setTimeout> | undefined;

async function applyLiveCommonsEventsChangeNow(): Promise<void> {
  try {
    const list = await listCachedCommonsPublicEvents(100);
    commonsPublicEvents.set(list);
    noteCommonsEventsLiveChange();
  } catch {
    // Leave the store untouched on failure.
  }
}

/** Debounced live-reload after a backend `commons_events_changed` event. */
export function applyLiveCommonsEventsChange(): void {
  clearTimeout(liveChangeDebounceTimer);
  liveChangeDebounceTimer = setTimeout(() => {
    liveChangeDebounceTimer = undefined;
    void applyLiveCommonsEventsChangeNow();
  }, LIVE_CHANGE_DEBOUNCE_MS);
}
