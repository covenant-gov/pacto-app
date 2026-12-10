import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import {
  fetchCommonsBroadcasts,
  fetchCommonsBroadcastsByRegion,
  fetchCommonsBroadcastsCached,
} from '../api/commons';
import {
  applyLiveCommonsChange,
  commonsBroadcasts,
  commonsFeedError,
  commonsFeedSyncing,
  getLastCommonsLiveChangeAt,
  mergeCommonsBroadcastsByRegion,
  refreshCommonsBroadcasts,
  resetCommonsPrefetchSession,
  scheduleCommonsStartupPrefetch,
} from './commons-prefetch';
import type { CommonsBroadcastDto } from './types';

vi.mock('../api/commons', () => ({
  fetchCommonsBroadcasts: vi.fn(),
  fetchCommonsBroadcastsCached: vi.fn(),
  fetchCommonsBroadcastsByTags: vi.fn(),
  fetchCommonsBroadcastsByRegion: vi.fn(),
}));

vi.mock('./commons-lists', async () => {
  const { writable } = await import('svelte/store');
  return {
    hydrateCommonsLists: vi.fn().mockResolvedValue(undefined),
    resetCommonsLists: vi.fn(),
    commonsLists: writable({
      followedTags: [],
      followedBundles: [],
      mutedTags: [],
      bundles: [],
      followedRegions: [],
    }),
  };
});

vi.mock('../utils/tauri-errors', () => ({
  getInvokeErrorMessage: vi.fn((e: unknown, fallback: string) =>
    typeof e === 'string' && e ? e : fallback
  ),
}));

describe('commons-prefetch', () => {
  beforeEach(() => {
    resetCommonsPrefetchSession();
    vi.clearAllMocks();
  });

  afterEach(() => {
    resetCommonsPrefetchSession();
  });

  function makeDto(): CommonsBroadcastDto {
    return {
      eventId: 'evt1',
      authorNpub: 'npub1author',
      subject: 'user',
      subjectId: 'npub1author',
      message: 'Hello',
      durationHours: 24,
      expiresAt: 1_000_000,
      tags: ['neo'],
      createdAt: 1,
    };
  }

  it('resetCommonsPrefetchSession clears stores and allows another prefetch', async () => {
    vi.mocked(fetchCommonsBroadcastsCached).mockResolvedValue([]);

    scheduleCommonsStartupPrefetch();
    await vi.waitFor(() => expect(fetchCommonsBroadcastsCached).toHaveBeenCalledTimes(1));

    resetCommonsPrefetchSession();
    expect(get(commonsBroadcasts)).toEqual([]);
    expect(get(commonsFeedError)).toBeNull();
    expect(get(commonsFeedSyncing)).toBe(false);

    scheduleCommonsStartupPrefetch();
    await vi.waitFor(() => expect(fetchCommonsBroadcastsCached).toHaveBeenCalledTimes(2));
  });

  it('scheduleCommonsStartupPrefetch ignores cached prefetch errors', async () => {
    vi.mocked(fetchCommonsBroadcastsCached).mockRejectedValueOnce(new Error('db locked'));

    scheduleCommonsStartupPrefetch();

    await vi.waitFor(() => expect(fetchCommonsBroadcastsCached).toHaveBeenCalledTimes(1));
    expect(get(commonsBroadcasts)).toEqual([]);
  });
  it('scheduleCommonsStartupPrefetch loads cached broadcasts into the store', async () => {
    const rows = [makeDto()];
    vi.mocked(fetchCommonsBroadcastsCached).mockResolvedValue(rows);

    scheduleCommonsStartupPrefetch();

    await vi.waitFor(() => expect(fetchCommonsBroadcastsCached).toHaveBeenCalledTimes(1));
    expect(get(commonsBroadcasts)).toEqual(rows);
  });

  it('scheduleCommonsStartupPrefetch is idempotent', async () => {
    vi.mocked(fetchCommonsBroadcastsCached).mockResolvedValue([]);

    scheduleCommonsStartupPrefetch();
    scheduleCommonsStartupPrefetch();

    await vi.waitFor(() => expect(fetchCommonsBroadcastsCached).toHaveBeenCalledTimes(1));
  });

  it('mergeCommonsBroadcastsByRegion merges rows from the region fetch', async () => {
    const existing = [makeDto()];
    commonsBroadcasts.set(existing);
    const extra: CommonsBroadcastDto = {
      ...makeDto(),
      eventId: 'evt-region',
      authorNpub: 'npub1region',
      subjectId: 'npub1region',
      regionCode: 'us-ca',
    };
    vi.mocked(fetchCommonsBroadcastsByRegion).mockResolvedValue([extra]);

    await mergeCommonsBroadcastsByRegion('us-ca');

    expect(fetchCommonsBroadcastsByRegion).toHaveBeenCalledWith('us-ca', 100);
    expect(get(commonsBroadcasts).map((b) => b.eventId).sort()).toEqual(['evt-region', 'evt1']);
  });

  it('refreshCommonsBroadcasts loads rows into the store', async () => {
    const rows = [makeDto()];
    vi.mocked(fetchCommonsBroadcasts).mockResolvedValue(rows);

    const result = await refreshCommonsBroadcasts();

    expect(fetchCommonsBroadcasts).toHaveBeenCalledWith(100);
    expect(result).toEqual(rows);
    expect(get(commonsBroadcasts)).toEqual(rows);
    expect(get(commonsFeedSyncing)).toBe(false);
    expect(get(commonsFeedError)).toBeNull();
  });

  it('refreshCommonsBroadcasts handles errors and clears the store', async () => {
    vi.mocked(fetchCommonsBroadcasts).mockRejectedValue('network error');

    const result = await refreshCommonsBroadcasts();

    expect(result).toEqual([]);
    expect(get(commonsBroadcasts)).toEqual([]);
    expect(get(commonsFeedError)).toBe('network error');
    expect(get(commonsFeedSyncing)).toBe(false);
  });

  it('refreshCommonsBroadcasts in silent mode does not toggle syncing', async () => {
    const rows = [makeDto()];
    vi.mocked(fetchCommonsBroadcasts).mockResolvedValue(rows);

    await refreshCommonsBroadcasts({ silent: true });

    expect(get(commonsBroadcasts)).toEqual(rows);
    expect(get(commonsFeedSyncing)).toBe(false);
  });

  describe('applyLiveCommonsChange', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('coalesces rapid calls into one cache read', async () => {
      const rows = [makeDto()];
      vi.mocked(fetchCommonsBroadcastsCached).mockResolvedValue(rows);

      applyLiveCommonsChange();
      applyLiveCommonsChange();
      applyLiveCommonsChange();
      await vi.advanceTimersByTimeAsync(250);

      expect(fetchCommonsBroadcastsCached).toHaveBeenCalledTimes(1);
      expect(get(commonsBroadcasts)).toEqual(rows);
      expect(getLastCommonsLiveChangeAt()).toBeGreaterThan(0);
    });

    it('resetCommonsPrefetchSession cancels a pending debounce and resets the timestamp', async () => {
      vi.mocked(fetchCommonsBroadcastsCached).mockResolvedValue([makeDto()]);

      applyLiveCommonsChange();
      resetCommonsPrefetchSession();
      await vi.advanceTimersByTimeAsync(250);

      expect(fetchCommonsBroadcastsCached).not.toHaveBeenCalled();
      expect(getLastCommonsLiveChangeAt()).toBe(0);
    });

    it('leaves the store untouched when the fetch rejects', async () => {
      const existing = [makeDto()];
      commonsBroadcasts.set(existing);
      vi.mocked(fetchCommonsBroadcastsCached).mockRejectedValue(new Error('db locked'));

      applyLiveCommonsChange();
      await vi.advanceTimersByTimeAsync(250);

      expect(get(commonsBroadcasts)).toEqual(existing);
      expect(getLastCommonsLiveChangeAt()).toBe(0);
    });
  });
});
