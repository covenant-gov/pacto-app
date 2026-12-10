/**
 * Warm Commons after unlock: cached broadcasts (DB-only).
 */

import { get, writable } from 'svelte/store';
import {
  fetchCommonsBroadcasts,
  fetchCommonsBroadcastsByTags,
  fetchCommonsBroadcastsByRegion,
  fetchCommonsBroadcastsCached,
} from '../api/commons';
import { commonsLists, hydrateCommonsLists, resetCommonsLists } from './commons-lists';
import { activeFollowedRegions } from './followed-regions';
import { dedupeCommonsBroadcasts } from './commons-feed';
import { getInvokeErrorMessage } from '../utils/tauri-errors';
import type { CommonsBroadcastDto } from './types';
import { t } from 'svelte-i18n';

export const commonsBroadcasts = writable<CommonsBroadcastDto[]>([]);
export const commonsFeedSyncing = writable(false);
export const commonsFeedError = writable<string | null>(null);

const LIVE_CHANGE_DEBOUNCE_MS = 250;

let prefetchStarted = false;
let liveChangeDebounceTimer: ReturnType<typeof setTimeout> | undefined;
let lastLiveChangeAt = 0;

export function resetCommonsPrefetchSession(): void {
  prefetchStarted = false;
  commonsBroadcasts.set([]);
  commonsFeedError.set(null);
  commonsFeedSyncing.set(false);
  resetCommonsLists();
  clearTimeout(liveChangeDebounceTimer);
  liveChangeDebounceTimer = undefined;
  lastLiveChangeAt = 0;
}

async function prefetchCachedBroadcasts(): Promise<void> {
  try {
    const rows = await fetchCommonsBroadcastsCached(100);
    if (rows.length > 0) {
      commonsBroadcasts.set(rows);
    }
  } catch {
    // No account selected yet, or DB unavailable — safe to ignore.
  }
}

/** Idempotent: last-session broadcast cache after unlock. */
export function scheduleCommonsStartupPrefetch(): void {
  if (prefetchStarted) return;
  prefetchStarted = true;
  void prefetchCachedBroadcasts();
  void hydrateCommonsLists().then(() => mergeFollowedRegionBroadcasts());
}

export async function mergeFollowedRegionBroadcasts(): Promise<void> {
  const codes = activeFollowedRegions(get(commonsLists).followedRegions).map((r) => r.code);
  await Promise.all(codes.map((code) => mergeCommonsBroadcastsByRegion(code)));
}

export async function mergeCommonsBroadcastsByTags(tags: string[]): Promise<void> {
  if (tags.length === 0) return;
  try {
    const rows = await fetchCommonsBroadcastsByTags(tags, 100);
    commonsBroadcasts.update((current) => dedupeCommonsBroadcasts([...rows, ...current]));
  } catch {
    // Keep the cached feed if the tagged fetch fails.
  }
}

export async function mergeCommonsBroadcastsByRegion(regionCode: string): Promise<void> {
  if (!regionCode.trim()) return;
  try {
    const rows = await fetchCommonsBroadcastsByRegion(regionCode, 100);
    commonsBroadcasts.update((current) => dedupeCommonsBroadcasts([...rows, ...current]));
  } catch {
    // Keep the cached feed if the region fetch fails.
  }
}

export async function refreshCommonsBroadcasts(
  options: { silent?: boolean } = {}
): Promise<CommonsBroadcastDto[]> {
  const silent = options.silent ?? false;
  if (!silent) commonsFeedSyncing.set(true);
  commonsFeedError.set(null);
  try {
    const rows = await fetchCommonsBroadcasts(100);
    commonsBroadcasts.set(rows);
    return rows;
  } catch (e: unknown) {
    const message = getInvokeErrorMessage(e, get(t)('commons.errors.loadFeedFailed'));
    commonsFeedError.set(message);
    if (!silent) {
      commonsBroadcasts.set([]);
    }
    return get(commonsBroadcasts);
  } finally {
    if (!silent) commonsFeedSyncing.set(false);
  }
}

async function applyLiveCommonsChangeNow(): Promise<void> {
  try {
    // Re-read the DB cache rather than splicing client-side: the backend already
    // applies dedupe/replacement/cancellation ordering in list_active_broadcasts.
    const rows = await fetchCommonsBroadcastsCached(100);
    commonsBroadcasts.set(rows);
    lastLiveChangeAt = Date.now();
  } catch {
    // Leave the store untouched on failure.
  }
}

/** Debounced live-reload after a backend `commons_broadcasts_changed` event. */
export function applyLiveCommonsChange(): void {
  clearTimeout(liveChangeDebounceTimer);
  liveChangeDebounceTimer = setTimeout(() => {
    liveChangeDebounceTimer = undefined;
    void applyLiveCommonsChangeNow();
  }, LIVE_CHANGE_DEBOUNCE_MS);
}

/** Ms epoch of the last applied live change, or 0 if none this session. */
export function getLastCommonsLiveChangeAt(): number {
  return lastLiveChangeAt;
}
