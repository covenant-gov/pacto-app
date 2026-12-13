import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { writable } from 'svelte/store';
import { runPostLoginNetworkSync, hasRunPostLoginNetworkSyncThisSession, resetPostLoginNetworkSyncSession } from './post-login-sync';
import { installWakeSyncHandlers } from './wake-sync';
import * as updateCheck from '../updater/update-check';
import {
  startupCheckEnabled,
  markStartupCheckRun,
  resetStartupCheckSession,
  getHasRunStartupCheckThisSession,
} from '../../stores/startup-check';

const scheduleCommonsStartupPrefetch = vi.fn();
const apiConnect = vi.fn();
const monitorRelayConnections = vi.fn().mockResolvedValue(undefined);
const fetchMessages = vi.fn();
const refreshProfileNow = vi.fn();
const ownProfileResult = vi.fn().mockResolvedValue({ id: 'npub1test' });
const ownProfileRequested = vi.fn().mockResolvedValue(undefined);
const startProfileLoad = vi.fn((npub: string) => ({
  profile: ownProfileResult(npub),
  requested: ownProfileRequested(npub),
}));
const syncMlsGroupsNow = vi.fn();
const startNotifs = vi.fn().mockResolvedValue(true);
// Backed by a real writable store (not just a spy) so wake-sync's own `get(dmSyncStatus)`
// guard observes the same state this module writes — needed to test the two modules'
// interaction, not just that `.set` was called.
const dmSyncStatusStore = writable<'idle' | 'syncing' | 'finished' | 'behind' | 'stalled'>('idle');
const dmSyncStatusSet = vi.fn((...args: [string]) => dmSyncStatusStore.set(args[0] as never));
const dmLog = vi.fn();
const dmError = vi.fn();
const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

// Capture the `relay_status_change` listener so a test can drive the startNotifs retry.
type RelayStatusEvent = { payload: { url: string; status: string } };
let relayStatusListeners: Array<(e: RelayStatusEvent) => unknown> = [];
const unlistenMock = vi.fn();
const listen = vi.fn(async (event: string, handler: (e: RelayStatusEvent) => unknown) => {
  if (event === 'relay_status_change') relayStatusListeners.push(handler);
  return unlistenMock;
});

vi.mock('../api', () => ({
  listen: (...args: unknown[]) =>
    listen(...(args as [string, (e: RelayStatusEvent) => unknown])),
}));

vi.mock('../api/auth', () => ({
  connect: (...args: unknown[]) => apiConnect(...args),
}));

vi.mock('../api/relays', () => ({
  monitorRelayConnections: (...args: unknown[]) => monitorRelayConnections(...args),
}));

vi.mock('../api/nostr', () => ({
  fetchMessages: (...args: unknown[]) => fetchMessages(...args),
  refreshProfileNow: (...args: unknown[]) => refreshProfileNow(...args),
  startNotifs: (...args: unknown[]) => startNotifs(...args),
  syncMlsGroupsNow: (...args: unknown[]) => syncMlsGroupsNow(...args),
}));

const reloadOpenChannelHistoryIfVisible = vi.fn();

vi.mock('../mls/open-channel-history', () => ({
  reloadOpenChannelHistoryIfVisible: (...args: unknown[]) =>
    reloadOpenChannelHistoryIfVisible(...args),
}));

vi.mock('../utils/dm-debug', () => ({
  dmLog: (...args: unknown[]) => dmLog(...args),
  dmError: (...args: unknown[]) => dmError(...args),
}));

const fetchDmPins = vi.fn().mockResolvedValue(null);
const applyRemoteDmPins = vi.fn();

vi.mock('../api/dm-pins', () => ({
  fetchDmPins: (...args: unknown[]) => fetchDmPins(...args),
}));

vi.mock('../../stores/dm', () => ({
  dmSyncStatus: {
    set: (...args: unknown[]) => dmSyncStatusSet(...(args as [string])),
    subscribe: (...args: Parameters<typeof dmSyncStatusStore.subscribe>) =>
      dmSyncStatusStore.subscribe(...args),
  },
  applyRemoteDmPins: (...args: unknown[]) => applyRemoteDmPins(...args),
}));

vi.mock('../../stores/profiles', () => ({
  startProfileLoad: (npub: string) => startProfileLoad(npub),
}));

vi.mock('../commons/commons-prefetch', () => ({
  scheduleCommonsStartupPrefetch: (...args: unknown[]) =>
    scheduleCommonsStartupPrefetch(...args),
}));

vi.mock('../updater/update-check', () => ({
  checkForUpdates: vi.fn().mockResolvedValue(undefined),
  isDevBuild: vi.fn().mockReturnValue(false),
  updateStatus: { setStatus: vi.fn() },
  resetUpdateStatus: vi.fn(),
  setIsDevBuildForTest: vi.fn(),
}));

describe('runPostLoginNetworkSync', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.clearAllMocks();
    relayStatusListeners = [];
    startNotifs.mockResolvedValue(true);
    fetchDmPins.mockResolvedValue(null);
    ownProfileResult.mockResolvedValue({ id: 'npub1test' });
    ownProfileRequested.mockResolvedValue(undefined);
    dmSyncStatusStore.set('idle');
    resetStartupCheckSession();
    startupCheckEnabled.set(false);
    resetPostLoginNetworkSyncSession();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    consoleError.mockClear();
    dmSyncStatusStore.set('idle');
    resetStartupCheckSession();
    startupCheckEnabled.set(false);
    resetPostLoginNetworkSyncSession();
  });


  async function flushAsync(): Promise<void> {
    await vi.advanceTimersByTimeAsync(0);
    await Promise.resolve();
  }

  it('starts commons prefetch and sets sync status', async () => {
    const connectDeferred = Promise.withResolvers<void>();
    apiConnect.mockReturnValue(connectDeferred.promise);
    fetchMessages.mockResolvedValue(undefined);
    refreshProfileNow.mockResolvedValue(undefined);
    syncMlsGroupsNow.mockResolvedValue(undefined);

    runPostLoginNetworkSync('npub1test');
    expect(scheduleCommonsStartupPrefetch).toHaveBeenCalled();
    expect(dmLog).toHaveBeenCalledWith('post-login: connect()');

    connectDeferred.resolve();
    await flushAsync();

    expect(dmLog).toHaveBeenCalledWith('post-login: connect() done');
    expect(dmLog).toHaveBeenCalledWith('post-login: fetchMessages(true)');
    expect(dmSyncStatusSet).toHaveBeenCalledWith('syncing');
    expect(fetchMessages).toHaveBeenCalledWith(true);
    expect(startProfileLoad).toHaveBeenCalledWith('npub1test');
    expect(refreshProfileNow).toHaveBeenCalledWith('npub1test');
    expect(startProfileLoad.mock.invocationCallOrder[0]).toBeLessThan(
      fetchMessages.mock.invocationCallOrder[0]
    );
    expect(startProfileLoad.mock.invocationCallOrder[0]).toBeLessThan(
      refreshProfileNow.mock.invocationCallOrder[0]
    );
    expect(startNotifs).toHaveBeenCalled();
    expect(startNotifs.mock.invocationCallOrder[0]).toBeLessThan(
      fetchMessages.mock.invocationCallOrder[0]
    );
    expect(syncMlsGroupsNow).toHaveBeenCalledWith(null);
    expect(dmLog).toHaveBeenCalledWith('post-login: network sync done');
    expect(monitorRelayConnections).toHaveBeenCalled();
  });

  it('does not let a focus event during pending apiConnect() bypass the wake-sync guard', async () => {
    // Regression: wake-sync's only guard against a competing catch-up fetch is
    // `dmSyncStatus === 'syncing'`. If that flip happened only after `await apiConnect()`,
    // a focus/visibilitychange/resume event landing while connect is still pending would
    // slip past the guard and fire fetchMessages(false) against a still-zero watermark.
    const connectDeferred = Promise.withResolvers<void>();
    apiConnect.mockReturnValue(connectDeferred.promise);
    fetchMessages.mockResolvedValue(undefined);
    refreshProfileNow.mockResolvedValue(undefined);
    syncMlsGroupsNow.mockResolvedValue(undefined);

    const handlers: { focus: (() => void) | null } = { focus: null };
    vi.stubGlobal('window', {
      addEventListener: (event: string, handler: () => void) => {
        if (event === 'focus') handlers.focus = handler;
      },
      removeEventListener: vi.fn(),
    } as unknown as Window);
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    } as unknown as Document);

    const cleanupWakeSync = installWakeSyncHandlers();

    runPostLoginNetworkSync('npub1test');
    // dmSyncStatus flips to 'syncing' synchronously, before apiConnect() resolves.
    expect(dmSyncStatusSet).toHaveBeenCalledWith('syncing');

    expect(handlers.focus).toBeTruthy();
    handlers.focus?.();
    await vi.advanceTimersByTimeAsync(50); // past wake-sync's debounce window

    expect(fetchMessages).not.toHaveBeenCalled();

    cleanupWakeSync();
    connectDeferred.resolve();
    await flushAsync();
  });

  it('restores own Kind 0 before the message backfill and waits for it before refresh', async () => {
    apiConnect.mockResolvedValue(undefined);
    fetchMessages.mockReturnValue(Promise.withResolvers<void>().promise); // backfill still running
    refreshProfileNow.mockResolvedValue(undefined);
    syncMlsGroupsNow.mockResolvedValue(undefined);
    const ownProfile = Promise.withResolvers<{ id: string }>();
    ownProfileResult.mockReturnValue(ownProfile.promise);

    runPostLoginNetworkSync('npub1test');
    await flushAsync();

    expect(startProfileLoad).toHaveBeenCalledWith('npub1test');
    expect(fetchMessages).toHaveBeenCalledWith(true);
    expect(refreshProfileNow).not.toHaveBeenCalled();

    ownProfile.resolve({ id: 'npub1test' });
    await flushAsync();

    expect(refreshProfileNow).toHaveBeenCalledWith('npub1test');
  });

  it('holds the message backfill until the own Kind 0 request is sent', async () => {
    apiConnect.mockResolvedValue(undefined);
    fetchMessages.mockResolvedValue(undefined);
    refreshProfileNow.mockResolvedValue(undefined);
    syncMlsGroupsNow.mockResolvedValue(undefined);
    const requested = Promise.withResolvers<void>();
    ownProfileRequested.mockReturnValue(requested.promise);

    runPostLoginNetworkSync('npub1test');
    await flushAsync();

    expect(startProfileLoad).toHaveBeenCalledWith('npub1test');
    expect(fetchMessages).not.toHaveBeenCalled();

    requested.resolve();
    await flushAsync();

    expect(fetchMessages).toHaveBeenCalledWith(true);
  });

  it('logs own profile hydrate failure and continues', async () => {
    apiConnect.mockResolvedValue(undefined);
    fetchMessages.mockResolvedValue(undefined);
    refreshProfileNow.mockResolvedValue(undefined);
    syncMlsGroupsNow.mockResolvedValue(undefined);
    const err = new Error('relays down');
    ownProfileResult.mockRejectedValueOnce(err);

    runPostLoginNetworkSync('npub1test');
    await flushAsync();

    expect(console.error).toHaveBeenCalledWith('Own profile hydrate failed:', err);
    expect(refreshProfileNow).toHaveBeenCalledWith('npub1test');
    expect(syncMlsGroupsNow).toHaveBeenCalledWith(null);
  });

  it('sets hasRunPostLoginNetworkSyncThisSession synchronously, before any async work starts', () => {
    // Regression: +page.svelte's onMount fallback reads this flag right after
    // isAuthenticated flips true (mounting is gated on it by +layout.svelte). If the flag
    // only flipped after an await, that fallback would race ahead and fire a second,
    // overlapping fetchMessages(true) alongside this function's own call.
    expect(hasRunPostLoginNetworkSyncThisSession).toBe(false);
    apiConnect.mockReturnValue(Promise.withResolvers<void>().promise); // never resolves
    runPostLoginNetworkSync('npub1test');
    expect(hasRunPostLoginNetworkSyncThisSession).toBe(true);
  });

  it('logs connect errors and continues', async () => {
    const connectDeferred = Promise.withResolvers<void>();
    apiConnect.mockReturnValue(connectDeferred.promise);
    fetchMessages.mockResolvedValue(undefined);
    refreshProfileNow.mockResolvedValue(undefined);
    syncMlsGroupsNow.mockResolvedValue(undefined);

    runPostLoginNetworkSync('npub1test');
    const err = new Error('connect failed');
    connectDeferred.reject(err);

    await flushAsync();

    expect(console.error).toHaveBeenCalledWith('connect after login failed:', err);
    expect(dmSyncStatusSet).toHaveBeenCalledWith('syncing');
    expect(refreshProfileNow).toHaveBeenCalledWith('npub1test');
  });

  it('logs monitorRelayConnections rejection', async () => {
    apiConnect.mockResolvedValue(undefined);
    fetchMessages.mockResolvedValue(undefined);
    refreshProfileNow.mockResolvedValue(undefined);
    syncMlsGroupsNow.mockResolvedValue(undefined);
    const err = new Error('monitor failed');
    monitorRelayConnections.mockRejectedValueOnce(err);

    runPostLoginNetworkSync('npub1test');
    await flushAsync();

    expect(console.error).toHaveBeenCalledWith('monitor_relay_connections failed:', err);
  });

  it('logs fetchMessages rejection', async () => {
    apiConnect.mockResolvedValue(undefined);
    const fetchDeferred = Promise.withResolvers<undefined>();
    fetchMessages.mockReturnValue(fetchDeferred.promise);
    refreshProfileNow.mockResolvedValue(undefined);
    syncMlsGroupsNow.mockResolvedValue(undefined);

    runPostLoginNetworkSync('npub1test');
    const err = new Error('fetch failed');
    fetchDeferred.reject(err);

    await flushAsync();

    expect(console.error).toHaveBeenCalledWith('fetch_messages failed:', err);
  });

  it('applies remote dm pins after connect', async () => {
    apiConnect.mockResolvedValue(undefined);
    fetchMessages.mockResolvedValue(undefined);
    refreshProfileNow.mockResolvedValue(undefined);
    syncMlsGroupsNow.mockResolvedValue(undefined);
    fetchDmPins.mockResolvedValueOnce({ npubs: ['npub1friend'], createdAt: 42 });

    runPostLoginNetworkSync('npub1test');
    await flushAsync();

    expect(fetchDmPins).toHaveBeenCalled();
    expect(applyRemoteDmPins).toHaveBeenCalledWith(['npub1friend'], 42);
  });

  it('logs fetch_dm_pins rejection', async () => {
    apiConnect.mockResolvedValue(undefined);
    fetchMessages.mockResolvedValue(undefined);
    refreshProfileNow.mockResolvedValue(undefined);
    syncMlsGroupsNow.mockResolvedValue(undefined);
    const err = new Error('pins failed');
    fetchDmPins.mockRejectedValueOnce(err);

    runPostLoginNetworkSync('npub1test');
    await flushAsync();

    expect(console.error).toHaveBeenCalledWith('fetch_dm_pins failed:', err);
  });

  it('logs refreshProfileNow rejection', async () => {
    apiConnect.mockResolvedValue(undefined);
    fetchMessages.mockResolvedValue(undefined);
    const refreshDeferred = Promise.withResolvers<void>();
    refreshProfileNow.mockReturnValue(refreshDeferred.promise);
    syncMlsGroupsNow.mockResolvedValue(undefined);

    runPostLoginNetworkSync('npub1test');
    const err = new Error('refresh failed');
    refreshDeferred.reject(err);

    await flushAsync();

    expect(console.error).toHaveBeenCalledWith('Auto profile refresh failed:', err);
  });

  it('reloads the open channel history after syncMlsGroupsNow settles', async () => {
    apiConnect.mockResolvedValue(undefined);
    fetchMessages.mockResolvedValue(undefined);
    refreshProfileNow.mockResolvedValue(undefined);
    const mlsDeferred = Promise.withResolvers<undefined>();
    syncMlsGroupsNow.mockReturnValue(mlsDeferred.promise);

    runPostLoginNetworkSync('npub1test');
    await flushAsync();

    expect(syncMlsGroupsNow).toHaveBeenCalledWith(null);
    expect(reloadOpenChannelHistoryIfVisible).not.toHaveBeenCalled();

    mlsDeferred.resolve(undefined);
    await flushAsync();

    expect(reloadOpenChannelHistoryIfVisible).toHaveBeenCalledTimes(1);
  });

  it('logs syncMlsGroupsNow rejection', async () => {
    apiConnect.mockResolvedValue(undefined);
    fetchMessages.mockResolvedValue(undefined);
    refreshProfileNow.mockResolvedValue(undefined);
    const mlsDeferred = Promise.withResolvers<undefined>();
    syncMlsGroupsNow.mockReturnValue(mlsDeferred.promise);

    runPostLoginNetworkSync('npub1test');
    const err = new Error('mls failed');
    mlsDeferred.reject(err);

    await flushAsync();

    expect(console.error).toHaveBeenCalledWith('syncMlsGroupsNow after login failed:', err);
  });

  it('retries startNotifs when a relay connects after the first attempt fails', async () => {
    apiConnect.mockResolvedValue(undefined);
    fetchMessages.mockResolvedValue(undefined);
    refreshProfileNow.mockResolvedValue(undefined);
    syncMlsGroupsNow.mockResolvedValue(undefined);
    // First attempt fails (relays still coming up); the retry then succeeds.
    startNotifs.mockRejectedValueOnce(new Error('no relays specified'));

    runPostLoginNetworkSync('npub1test');
    await flushAsync();

    // First attempt rejected, was logged, and a relay_status_change listener is now armed.
    expect(startNotifs).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith('notifs failed:', expect.any(Error));
    expect(relayStatusListeners).toHaveLength(1);

    // A non-connected status must not trigger a retry.
    await relayStatusListeners[0]({ payload: { url: 'wss://r', status: 'connecting' } });
    expect(startNotifs).toHaveBeenCalledTimes(1);

    // A relay reaching `connected` drives the retry, which succeeds and unlistens.
    await relayStatusListeners[0]({ payload: { url: 'wss://r', status: 'connected' } });
    await flushAsync();

    expect(startNotifs).toHaveBeenCalledTimes(2);
    expect(unlistenMock).toHaveBeenCalledTimes(1);

    // Once settled, further connect events do not re-invoke startNotifs.
    await relayStatusListeners[0]({ payload: { url: 'wss://r', status: 'connected' } });
    expect(startNotifs).toHaveBeenCalledTimes(2);
  });

  describe('startup update check', () => {
    beforeEach(() => {
      vi.spyOn(updateCheck, 'isDevBuild').mockReturnValue(false);
      vi.spyOn(updateCheck, 'checkForUpdates').mockResolvedValue(undefined);
    });

    it('does not check when the preference is disabled', async () => {
      startupCheckEnabled.set(false);
      runPostLoginNetworkSync('npub1');
      await flushAsync();
      expect(updateCheck.checkForUpdates).not.toHaveBeenCalled();
    });

    it('does not check when the session has already been checked', async () => {
      startupCheckEnabled.set(true);
      markStartupCheckRun();
      runPostLoginNetworkSync('npub1');
      await flushAsync();
      expect(updateCheck.checkForUpdates).not.toHaveBeenCalled();
      expect(getHasRunStartupCheckThisSession()).toBe(true);
    });

    it('does not check in dev builds', async () => {
      vi.spyOn(updateCheck, 'isDevBuild').mockReturnValue(true);
      startupCheckEnabled.set(true);
      runPostLoginNetworkSync('npub1');
      await flushAsync();
      expect(updateCheck.checkForUpdates).not.toHaveBeenCalled();
    });

    it('runs exactly once when enabled in a release build', async () => {
      startupCheckEnabled.set(true);
      runPostLoginNetworkSync('npub1');
      await flushAsync();
      expect(updateCheck.checkForUpdates).toHaveBeenCalledTimes(1);
      expect(updateCheck.checkForUpdates).toHaveBeenCalledWith({ background: true });
      expect(getHasRunStartupCheckThisSession()).toBe(true);

      runPostLoginNetworkSync('npub1');
      await flushAsync();
      expect(updateCheck.checkForUpdates).toHaveBeenCalledTimes(1);
    });

    it('calls updateStatus.setStatus when an update is found', async () => {
      startupCheckEnabled.set(true);
      vi.spyOn(updateCheck, 'checkForUpdates').mockImplementation(async () => {
        updateCheck.updateStatus.setStatus('available', {
          currentVersion: '0.2.0',
          availableVersion: '0.3.0',
        });
      });
      runPostLoginNetworkSync('npub1');
      await flushAsync();
      expect(updateCheck.updateStatus.setStatus).toHaveBeenCalledWith('available', {
        currentVersion: '0.2.0',
        availableVersion: '0.3.0',
      });
    });
  });
});
