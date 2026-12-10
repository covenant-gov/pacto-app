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
    expect(setDmChatMute).toHaveBeenCalledWith(chatId, expect.any(Number));
    expect(isMuteActive(get(dmMutesByChatId)[chatId])).toBe(true);
    expect(durationMatchingMute(get(dmMutesByChatId)[chatId])).toBe('1h');

    await toggleDmMute(chatId, '1h');
    expect(clearDmChatMute).toHaveBeenCalledWith(chatId);
    expect(get(dmMutesByChatId)[chatId]).toBeUndefined();
  });

  it('prunes expired mutes without clearing forever', () => {
    const now = Math.floor(Date.now() / 1000);
    hydrateDmMutes([
      { chatId: 'npub1expired', mutedUntil: now - 10 },
      { chatId: 'npub1active', mutedUntil: now + 3600 },
      { chatId: 'npub1forever', mutedUntil: null },
    ]);
    expect(get(dmMutesByChatId)['npub1expired']).toBeUndefined();
    expect(get(dmMutesByChatId)['npub1active']).toBe(now + 3600);
    expect(get(dmMutesByChatId)['npub1forever']).toBeNull();

    dmMutesByChatId.set({
      npub1stale: now - 1,
      npub1keep: null,
    });
    const expired = pruneExpiredDmMutes(now);
    expect(expired).toEqual(['npub1stale']);
    expect(get(dmMutesByChatId)).toEqual({ npub1keep: null });
  });

  it('clearDmMute removes a row and does not touch other chats', async () => {
    dmMutesByChatId.set({ a: null, b: 9_999_999 });
    await clearDmMute('a');
    expect(clearDmChatMute).toHaveBeenCalledWith('a');
    expect(get(dmMutesByChatId)).toEqual({ b: 9_999_999 });
  });
});
