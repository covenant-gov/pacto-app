import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { get } from 'svelte/store';

vi.mock('../lib/api/dm-mutes', () => ({
  setDmChatMute: vi.fn(() => Promise.resolve()),
  clearDmChatMute: vi.fn(() => Promise.resolve()),
  listDmChatMutes: vi.fn(() => Promise.resolve([])),
}));

import {
  clearDmMute,
  dmMutesByChatId,
  durationMatchingMute,
  hydrateDmMutes,
  isMuteActive,
  muteUntilForDuration,
  pruneExpiredDmMutes,
  resetDmMutes,
  toggleDmMute,
  type DmMuteState,
} from './dm-mutes';
import { clearDmChatMute, setDmChatMute } from '../lib/api/dm-mutes';

describe('dm-mutes store', () => {
  beforeEach(() => {
    resetDmMutes();
    vi.clearAllMocks();
  });

  afterEach(() => {
    resetDmMutes();
  });

  it('computes duration timestamps', () => {
    const now = 1_000_000;
    expect(muteUntilForDuration('1h', now)).toBe(now + 3600);
    expect(muteUntilForDuration('8h', now)).toBe(now + 8 * 3600);
    expect(muteUntilForDuration('1w', now)).toBe(now + 7 * 24 * 3600);
    expect(muteUntilForDuration('forever', now)).toBeNull();
  });

  it('treats null mutedUntil as forever-active', () => {
    expect(isMuteActive(null, 999)).toBe(true);
    expect(isMuteActive(undefined, 999)).toBe(false);
    expect(isMuteActive(500, 500)).toBe(false);
    expect(isMuteActive(501, 500)).toBe(true);
  });

  it('sets a 1h mute and toggles the same duration to clear', async () => {
    const chatId = 'npub1mutepeer';
    await toggleDmMute(chatId, '1h');
    expect(setDmChatMute).toHaveBeenCalledWith(chatId, expect.any(Number), '1h');
    expect(isMuteActive(get(dmMutesByChatId)[chatId]?.until)).toBe(true);
    expect(durationMatchingMute(get(dmMutesByChatId)[chatId])).toBe('1h');

    await toggleDmMute(chatId, '1h');
    expect(clearDmChatMute).toHaveBeenCalledWith(chatId);
    expect(get(dmMutesByChatId)[chatId]).toBeUndefined();
  });

  it('keeps a 1h mute checked after 30 minutes', async () => {
    const now = Math.floor(Date.now() / 1000);
    const state = { until: now + 1800, duration: '1h' as const };
    expect(durationMatchingMute(state, now)).toBe('1h');

    dmMutesByChatId.set({ npub1hour: state });
    await toggleDmMute('npub1hour', '1h');
    expect(clearDmChatMute).toHaveBeenCalledWith('npub1hour');
    expect(get(dmMutesByChatId).npub1hour).toBeUndefined();

    dmMutesByChatId.set({ npub1hour: state });
    vi.mocked(clearDmChatMute).mockClear();
    await toggleDmMute('npub1hour', 'forever');
    expect(clearDmChatMute).not.toHaveBeenCalled();
    expect(setDmChatMute).toHaveBeenCalledWith('npub1hour', null, 'forever');
  });

  it('shows no check for a timed mute stored before duration existed', () => {
    const now = 1_700_000_000;
    const timed: DmMuteState = { until: now + 1800, duration: null };
    const forever: DmMuteState = { until: null, duration: null };
    expect(durationMatchingMute(timed, now)).toBeNull();
    expect(durationMatchingMute(forever, now)).toBe('forever');
  });

  it('prunes expired mutes without clearing forever', () => {
    const now = Math.floor(Date.now() / 1000);
    hydrateDmMutes([
      { chatId: 'npub1expired', mutedUntil: now - 10, duration: '1h' },
      { chatId: 'npub1active', mutedUntil: now + 3600, duration: '1h' },
      { chatId: 'npub1forever', mutedUntil: null, duration: 'forever' },
    ]);
    expect(get(dmMutesByChatId)['npub1expired']).toBeUndefined();
    expect(get(dmMutesByChatId)['npub1active']).toEqual({ until: now + 3600, duration: '1h' });
    expect(get(dmMutesByChatId)['npub1forever']).toEqual({ until: null, duration: 'forever' });

    dmMutesByChatId.set({
      npub1stale: { until: now - 1, duration: '1h' },
      npub1keep: { until: null, duration: 'forever' },
    });
    const expired = pruneExpiredDmMutes(now);
    expect(expired).toEqual(['npub1stale']);
    expect(get(dmMutesByChatId)).toEqual({
      npub1keep: { until: null, duration: 'forever' },
    });
  });

  it('clearDmMute removes a row and does not touch other chats', async () => {
    dmMutesByChatId.set({
      a: { until: null, duration: 'forever' },
      b: { until: 9_999_999, duration: '1w' },
    });
    await clearDmMute('a');
    expect(clearDmChatMute).toHaveBeenCalledWith('a');
    expect(get(dmMutesByChatId)).toEqual({
      b: { until: 9_999_999, duration: '1w' },
    });
  });
});
