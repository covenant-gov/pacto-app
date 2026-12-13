import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';

const mockGetUnreadCounts = vi.hoisted(() => vi.fn());
vi.mock('../lib/api/notifications', () => ({
  getUnreadCounts: (...args: unknown[]) => mockGetUnreadCounts(...args),
}));

import {
  dmRequestsDot,
  dmSidebarCategoryForNpub,
  dmSpaceUnreadCount,
  dmTabHasUnread,
  dmThreadScrolledToBottom,
  hydrateUnreadCounts,
  mergeUnreadCounts,
  resetUnreadStore,
  unreadCountForChat,
  unreadCountsByChat,
} from './unread';
import { blockedDmNpubs, dmChatsByNpub, dmRequestMetaByNpub, pinnedDmNpubs } from './dm';
import { pendingMlsWelcomes } from './mls-chat';
import { setCurrentNpubForPersistence } from './persistence-context';
import type { PendingMlsWelcome } from '../lib/api/nostr';

function pendingWelcome(overrides: Partial<PendingMlsWelcome> = {}): PendingMlsWelcome {
  return {
    id: 'welcome-1',
    wrapper_event_id: 'ev-1',
    nostr_group_id: 'group-1',
    group_name: 'Alpha',
    group_description: null,
    group_admin_pubkeys: [],
    group_relays: [],
    welcomer: 'npub1inviter',
    member_count: 3,
    ...overrides,
  };
}

describe('unread', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    unreadCountsByChat.set({});
    dmThreadScrolledToBottom.set(false);
    dmChatsByNpub.set({});
    pinnedDmNpubs.set(new Set());
    blockedDmNpubs.set(new Set());
    dmRequestMetaByNpub.set({});
    pendingMlsWelcomes.set([]);
    setCurrentNpubForPersistence(null);
    mockGetUnreadCounts.mockReset();
    vi.unstubAllGlobals();
  });

  it('has expected initial values', () => {
    expect(get(unreadCountsByChat)).toEqual({});
    expect(get(dmThreadScrolledToBottom)).toBe(false);
  });

  it('hydrates counts for MLS chat ids as well as npub ids', async () => {
    mockGetUnreadCounts.mockResolvedValue({ npub1alice: 2, 'mls-group-1': 5 });
    await hydrateUnreadCounts();
    expect(get(unreadCountsByChat)).toEqual({ npub1alice: 2, 'mls-group-1': 5 });
  });

  it('a changed-entry event updates one chat via merge, leaving others untouched', () => {
    unreadCountsByChat.set({ npub1alice: 1, 'mls-group-1': 4 });
    mergeUnreadCounts({ 'mls-group-1': 7 });
    expect(unreadCountForChat('mls-group-1')).toBe(7);
    expect(unreadCountForChat('npub1alice')).toBe(1);
  });

  it('merging a zero entry clears that chat without affecting others', () => {
    unreadCountsByChat.set({ npub1alice: 3, npub1bob: 2 });
    mergeUnreadCounts({ npub1alice: 0 });
    expect(get(unreadCountsByChat)).toEqual({ npub1alice: 0, npub1bob: 2 });
  });

  it('returns zero from unreadCountForChat for an unknown chat', () => {
    expect(unreadCountForChat('unknown')).toBe(0);
  });

  it('resetUnreadStore clears the map', () => {
    unreadCountsByChat.set({ npub1alice: 3 });
    resetUnreadStore();
    expect(get(unreadCountsByChat)).toEqual({});
  });

  it('computes Friends unread from pinned and friends, and Requests from the muted dot', () => {
    dmChatsByNpub.set({
      alice: { npub: 'alice', hasFromMe: true, hasFromThem: true, lastAt: 1 },
      bob: { npub: 'bob', hasFromMe: false, hasFromThem: true, lastAt: 1 },
      carol: { npub: 'carol', hasFromMe: true, hasFromThem: false, lastAt: 1 },
      dave: { npub: 'dave', hasFromMe: true, hasFromThem: true, lastAt: 1 },
    });
    pinnedDmNpubs.set(new Set(['alice']));
    unreadCountsByChat.set({ alice: 1, bob: 1, carol: 1, dave: 1 });

    const flags = get(dmTabHasUnread);
    expect(flags.friends).toBe(true);
    expect(flags.requests).toBe(false);
  });

  it('Friends unread includes a pinned chat and clears when that count hits zero', () => {
    dmChatsByNpub.set({
      alice: { npub: 'alice', hasFromMe: true, hasFromThem: true, lastAt: 1 },
    });
    pinnedDmNpubs.set(new Set(['alice']));
    unreadCountsByChat.set({ alice: 2 });
    expect(get(dmTabHasUnread).friends).toBe(true);
    expect(get(dmSpaceUnreadCount)).toBe(2);

    mergeUnreadCounts({ alice: 0 });
    expect(get(dmTabHasUnread).friends).toBe(false);
  });

  it('sums pinned and friends unread and ignores MLS, requests, and pending', () => {
    dmChatsByNpub.set({
      alice: { npub: 'alice', hasFromMe: true, hasFromThem: true, lastAt: 3 },
      bob: { npub: 'bob', hasFromMe: true, hasFromThem: false, lastAt: 2 },
      carol: { npub: 'carol', hasFromMe: false, hasFromThem: true, lastAt: 1 },
      dave: { npub: 'dave', hasFromMe: true, hasFromThem: true, lastAt: 4 },
    });
    pinnedDmNpubs.set(new Set(['alice']));
    unreadCountsByChat.set({ alice: 2, bob: 3, carol: 4, dave: 1, 'mls-group-1': 9 });
    expect(get(dmSpaceUnreadCount)).toBe(3);
  });

  it('does not let a flood of request unreads change the Friends badge', () => {
    const chats: Record<string, { npub: string; hasFromMe: boolean; hasFromThem: boolean; lastAt: number }> = {
      alice: { npub: 'alice', hasFromMe: true, hasFromThem: true, lastAt: 1 },
    };
    const counts: Record<string, number> = { alice: 2 };
    for (let i = 0; i < 500; i++) {
      const npub = `req${i}`;
      chats[npub] = { npub, hasFromMe: false, hasFromThem: true, lastAt: i };
      counts[npub] = 9;
    }
    dmChatsByNpub.set(chats);
    unreadCountsByChat.set(counts);
    expect(get(dmSpaceUnreadCount)).toBe(2);
    expect(get(dmTabHasUnread).friends).toBe(true);
    expect(get(dmTabHasUnread).requests).toBe(false);
  });

  it('does not count a stranger request toward the DM space badge', () => {
    dmChatsByNpub.set({
      stranger: { npub: 'stranger', hasFromMe: false, hasFromThem: true, lastAt: 1 },
    });
    unreadCountsByChat.set({ stranger: 7 });
    expect(get(dmSpaceUnreadCount)).toBe(0);
    expect(get(dmTabHasUnread).requests).toBe(false);
  });

  it('shows the muted requests dot only while a squad invite is waiting', () => {
    expect(get(dmRequestsDot)).toBe(false);
    expect(get(dmTabHasUnread).requests).toBe(false);

    pendingMlsWelcomes.set([pendingWelcome()]);
    expect(get(dmRequestsDot)).toBe(true);
    expect(get(dmTabHasUnread).requests).toBe(true);

    pendingMlsWelcomes.set([]);
    expect(get(dmRequestsDot)).toBe(false);
    expect(get(dmTabHasUnread).requests).toBe(false);
  });

  it('shows the muted requests dot for a Known-tier request and ignores unknown and spam', () => {
    dmChatsByNpub.set({
      known: { npub: 'known', hasFromMe: false, hasFromThem: true, lastAt: 1 },
      spam: { npub: 'spam', hasFromMe: false, hasFromThem: true, lastAt: 1 },
      unknown: { npub: 'unknown', hasFromMe: false, hasFromThem: true, lastAt: 1 },
    });
    dmRequestMetaByNpub.set({
      known: { firstSeenAt: 1, tier: 'known', verifiedUsername: false, sharesSquad: false },
      spam: { firstSeenAt: 1, tier: 'spam', verifiedUsername: false, sharesSquad: false },
      unknown: { firstSeenAt: 1, tier: 'unknown', verifiedUsername: false, sharesSquad: false },
    });
    expect(get(dmRequestsDot)).toBe(true);
    expect(get(dmTabHasUnread).requests).toBe(true);

    dmRequestMetaByNpub.set({
      spam: { firstSeenAt: 1, tier: 'spam', verifiedUsername: false, sharesSquad: false },
      unknown: { firstSeenAt: 1, tier: 'unknown', verifiedUsername: false, sharesSquad: false },
    });
    expect(get(dmRequestsDot)).toBe(false);
    expect(get(dmTabHasUnread).requests).toBe(false);
  });

  it('re-exports dmSidebarCategoryForNpub', () => {
    dmChatsByNpub.set({
      alice: { npub: 'alice', hasFromMe: true, hasFromThem: true, lastAt: 1 },
    });
    pinnedDmNpubs.set(new Set(['alice']));
    expect(dmSidebarCategoryForNpub('alice', get(dmChatsByNpub), get(pinnedDmNpubs))).toBe('pinned');
    expect(dmSidebarCategoryForNpub('unknown', get(dmChatsByNpub), get(pinnedDmNpubs))).toBe('friends');
  });
});
