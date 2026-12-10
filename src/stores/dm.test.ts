import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { get } from 'svelte/store';
import {
  activeDmTab,
  pinnedDmNpubs,
  DM_PIN_CAP,
  pinDmNpub,
  unpinDmNpub,
  canPinDm,
  isMutualDmFriend,
  lastAppliedDmPinCreatedAt,
  applyRemoteDmPins,
  trimPinnedDmNpubsToEligible,
  parseStoredDmPins,
  resetDmPinSyncCursor,
  blockedDmNpubs,
  reportedDmNpubs,
  deletingDmNpubs,
  dmChatsByNpub,
  dmRequestMetaByNpub,
  knownRequestNpubs,
  acceptDmRequests,
  reportDmRequest,
  setDmMessagePolicyValue,
  dmMessagePolicy,
  parseDmMessagePolicy,
  parseDmTab,
  dmList,
  requestsList,
  pendingList,
  pinnedList,
  allDmEntriesUnified,
  dmSidebarCategoryForNpub,
  dmTabForCategory,
  setDmChatState,
  addPendingDm,
  activeDmId,
  backendDmMessages,
  dmThreadAnnouncementsByNpub,
  appendPendingOutboundDmMessage,
  removeOutboundDmMessage,
  patchOutboundDmMessage,
  patchOutboundWalletTxByHash,
  appendDmThreadAnnouncement,
  messageCountByChat,
  loadedOffsetByChat,
  typingByChat,
  deleteDmChat,
  revertDmChat,
  lastOpenedDmByTab,
  walletSidebarOpen,
  toggleWalletSidebar,
  closeWalletSidebar,
  composingNewChat,
  newChatDraftNpub,
  newChatDraftMessage,
  walletSendPrefillFromRequest,
  dmWalletPeerExchangeTick,
  dmSyncStatus,
  dmSendError,
  seedRelayHealth,
  applyRelayStatusChange,
  setRelayEnabledLocally,
  relayStatusByUrl,
  dmSyncStatusEffective,
  lastCatchUpSuccess,
  type DmChatSnapshot,
  type DmMessage,
} from './dm';
import {
  activeTopNavTab,
  activeView,
} from './navigation';
import { setCurrentNpubForPersistence } from './persistence-context';

vi.mock('../lib/api/dm-pins', () => ({
  publishDmPins: vi.fn().mockResolvedValue(1),
  fetchDmPins: vi.fn().mockResolvedValue(null),
}));

vi.mock('../lib/api/nostr', () => ({
  acceptDmRequest: vi.fn().mockResolvedValue(undefined),
  reportDmPeer: vi.fn().mockResolvedValue(undefined),
  setDmMessagePolicy: vi.fn().mockResolvedValue(undefined),
}));

function makeChat(npub: string, flags: { hasFromMe?: boolean; hasFromThem?: boolean; lastAt?: number } = {}) {
  return {
    npub,
    name: npub,
    hasFromMe: flags.hasFromMe ?? false,
    hasFromThem: flags.hasFromThem ?? false,
    lastAt: flags.lastAt ?? 1,
  };
}

describe('dm', () => {
  beforeEach(() => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v),
      removeItem: (k: string) => storage.delete(k),
      clear: () => storage.clear(),
      key: (i: number) => [...storage.keys()][i] ?? null,
      get length() {
        return storage.size;
      },
    } as Storage);
  });

  afterEach(() => {
    activeDmTab.set('friends');
    activeTopNavTab.set('commons');
    activeView.set('hub');
    pinnedDmNpubs.set(new Set());
    blockedDmNpubs.set(new Set());
    reportedDmNpubs.set(new Set());
    deletingDmNpubs.set(new Set());
    dmChatsByNpub.set({});
    dmRequestMetaByNpub.set({});
    dmMessagePolicy.set('everyone');
    activeDmId.set(null);
    backendDmMessages.set({});
    dmThreadAnnouncementsByNpub.set({});
    messageCountByChat.set({});
    loadedOffsetByChat.set({});
    typingByChat.set({});
    walletSidebarOpen.set(false);
    composingNewChat.set(false);
    newChatDraftNpub.set('');
    newChatDraftMessage.set('');
    walletSendPrefillFromRequest.set(null);
    dmWalletPeerExchangeTick.set(0);
    dmSyncStatus.set('idle');
    dmSendError.set(null);
    relayStatusByUrl.set({});
    lastCatchUpSuccess.set(null);
    lastOpenedDmByTab.set({ friends: null, requests: null, pending: null });
    resetDmPinSyncCursor();
    setCurrentNpubForPersistence(null);
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('has expected initial values', () => {
    expect(get(activeDmTab)).toBe('friends');
    expect(get(walletSidebarOpen)).toBe(false);
    expect(get(composingNewChat)).toBe(false);
    expect(get(newChatDraftNpub)).toBe('');
    expect(get(newChatDraftMessage)).toBe('');
    expect(get(dmWalletPeerExchangeTick)).toBe(0);
    expect(get(dmSendError)).toBeNull();
    expect(get(dmSyncStatus)).toBe('idle');
  });

  describe('wallet sidebar', () => {
    it('toggles the wallet sidebar', () => {
      activeDmId.set('npub1test');
      activeTopNavTab.set('dms');
      activeView.set('hub');
      toggleWalletSidebar();
      expect(get(walletSidebarOpen)).toBe(true);
      toggleWalletSidebar();
      expect(get(walletSidebarOpen)).toBe(false);
    });

    it('closes the wallet sidebar', () => {
      walletSidebarOpen.set(true);
      closeWalletSidebar();
      expect(get(walletSidebarOpen)).toBe(false);
    });
  });

  describe('derived lists', () => {
    it('classifies chats into friends, requests, pending, and pinned', () => {
      dmChatsByNpub.set({
        alice: makeChat('alice', { hasFromMe: true, hasFromThem: true, lastAt: 10 }),
        bob: makeChat('bob', { hasFromMe: false, hasFromThem: true, lastAt: 20 }),
        carol: makeChat('carol', { hasFromMe: true, hasFromThem: false, lastAt: 30 }),
        dave: makeChat('dave', { hasFromMe: true, hasFromThem: true, lastAt: 40 }),
        eve: makeChat('eve', { hasFromMe: true, hasFromThem: true, lastAt: 50 }),
      });
      pinnedDmNpubs.set(new Set(['dave']));
      blockedDmNpubs.set(new Set(['eve']));

      expect(get(dmList).map((e) => e.npub)).toEqual(['alice']);
      expect(get(requestsList).map((e) => e.npub)).toEqual(['bob']);
      expect(get(pendingList).map((e) => e.npub)).toEqual(['carol']);
      expect(get(pinnedList).map((e) => e.npub)).toEqual(['dave']);
      expect(get(allDmEntriesUnified).map((e) => e.npub)).toEqual(['dave', 'carol', 'bob', 'alice']);
    });

    it('lists Known-tier requests separately from unknown and spam', () => {
      dmChatsByNpub.set({
        bob: makeChat('bob', { hasFromMe: false, hasFromThem: true, lastAt: 20 }),
        spam: makeChat('spam', { hasFromMe: false, hasFromThem: true, lastAt: 10 }),
      });
      dmRequestMetaByNpub.set({
        bob: { firstSeenAt: 1, tier: 'known', verifiedUsername: true, sharesSquad: false },
        spam: { firstSeenAt: 1, tier: 'spam', verifiedUsername: false, sharesSquad: false },
      });
      expect(get(knownRequestNpubs)).toEqual(['bob']);
    });

    it('parses dm message policy', () => {
      expect(parseDmMessagePolicy('everyone')).toBe('everyone');
      expect(parseDmMessagePolicy('squads')).toBe('squads');
      expect(parseDmMessagePolicy('nobody')).toBe('nobody');
      expect(parseDmMessagePolicy('nope')).toBe('everyone');
    });

    it('persists accept without an outbound event into Friends', async () => {
      const { acceptDmRequest } = await import('../lib/api/nostr');
      dmChatsByNpub.set({
        bob: makeChat('bob', { hasFromMe: false, hasFromThem: true, lastAt: 20 }),
      });
      dmRequestMetaByNpub.set({
        bob: { firstSeenAt: 1, tier: 'unknown', verifiedUsername: false, sharesSquad: false },
      });
      await acceptDmRequests(['bob']);
      expect(acceptDmRequest).toHaveBeenCalledWith(['bob']);
      expect(get(dmChatsByNpub).bob.hasFromMe).toBe(true);
      expect(get(requestsList).map((e) => e.npub)).toEqual([]);
      expect(get(dmList).map((e) => e.npub)).toEqual(['bob']);
      expect(get(dmRequestMetaByNpub).bob).toBeUndefined();
    });

    it('report spam only calls reportDmPeer', async () => {
      const { reportDmPeer } = await import('../lib/api/nostr');
      await reportDmRequest('bob');
      expect(reportDmPeer).toHaveBeenCalledTimes(1);
      expect(reportDmPeer).toHaveBeenCalledWith('bob');
      expect(get(blockedDmNpubs).has('bob')).toBe(true);
      expect(get(reportedDmNpubs).has('bob')).toBe(true);
    });

    it('writes who-can-message-me policy', async () => {
      const { setDmMessagePolicy } = await import('../lib/api/nostr');
      await setDmMessagePolicyValue('squads');
      expect(setDmMessagePolicy).toHaveBeenCalledWith('squads');
      expect(get(dmMessagePolicy)).toBe('squads');
    });

    it('a flood of request npubs does not change the Friends list', () => {
      const requests: Record<string, ReturnType<typeof makeChat>> = {};
      for (let i = 0; i < 500; i++) {
        const npub = `req${i}`;
        requests[npub] = makeChat(npub, { hasFromMe: false, hasFromThem: true, lastAt: i });
      }
      dmChatsByNpub.set({
        alice: makeChat('alice', { hasFromMe: true, hasFromThem: true, lastAt: 999 }),
        dave: makeChat('dave', { hasFromMe: true, hasFromThem: true, lastAt: 998 }),
        ...requests,
      });
      pinnedDmNpubs.set(new Set(['dave']));
      expect(get(dmList).map((e) => e.npub)).toEqual(['alice']);
      expect(get(pinnedList).map((e) => e.npub)).toEqual(['dave']);
      expect(get(requestsList)).toHaveLength(500);
    });

    it('sorts by lastAt descending', () => {
      dmChatsByNpub.set({
        alice: makeChat('alice', { hasFromMe: true, hasFromThem: true, lastAt: 5 }),
        bob: makeChat('bob', { hasFromMe: true, hasFromThem: true, lastAt: 100 }),
        carol: makeChat('carol', { hasFromMe: true, hasFromThem: true, lastAt: 50 }),
      });
      expect(get(dmList).map((e) => e.npub)).toEqual(['bob', 'carol', 'alice']);
    });
  });

  describe('dmSidebarCategoryForNpub', () => {
    it('classifies by chat flags', () => {
      const chats = {
        alice: makeChat('alice', { hasFromMe: true, hasFromThem: true }),
        bob: makeChat('bob', { hasFromMe: false, hasFromThem: true }),
        carol: makeChat('carol', { hasFromMe: true, hasFromThem: false }),
      };
      expect(dmSidebarCategoryForNpub('alice', chats, new Set())).toBe('friends');
      expect(dmSidebarCategoryForNpub('bob', chats, new Set())).toBe('requests');
      expect(dmSidebarCategoryForNpub('carol', chats, new Set())).toBe('pending');
      expect(dmSidebarCategoryForNpub('alice', chats, new Set(['alice']))).toBe('pinned');
      expect(dmSidebarCategoryForNpub('unknown', chats, new Set())).toBe('friends');
    });

    it('maps pinned onto the Friends tab', () => {
      expect(dmTabForCategory('pinned')).toBe('friends');
      expect(dmTabForCategory('friends')).toBe('friends');
      expect(dmTabForCategory('requests')).toBe('requests');
      expect(dmTabForCategory('pending')).toBe('pending');
    });
  });

  describe('parseDmTab', () => {
    it('keeps known tabs and resets unknown values to friends', () => {
      expect(parseDmTab('requests')).toBe('requests');
      expect(parseDmTab('pending')).toBe('pending');
      expect(parseDmTab('friends')).toBe('friends');
      expect(parseDmTab('pinned')).toBe('friends');
      expect(parseDmTab('search')).toBe('friends');
      expect(parseDmTab(undefined)).toBe('friends');
    });
  });

  describe('setDmChatState and addPendingDm', () => {
    it('creates and updates chat state', () => {
      setDmChatState('alice', { name: 'Alice', hasFromMe: true, hasFromThem: true, lastAt: 10 });
      const chat = get(dmChatsByNpub)['alice'];
      expect(chat).toMatchObject({ npub: 'alice', name: 'Alice', hasFromMe: true, hasFromThem: true, lastAt: 10 });

      setDmChatState('alice', { hasFromThem: false });
      expect(get(dmChatsByNpub)['alice']?.hasFromThem).toBe(false);
    });

    it('adds a pending DM entry', () => {
      addPendingDm('alice');
      const chat = get(dmChatsByNpub)['alice'];
      expect(chat?.hasFromMe).toBe(true);
      expect(chat?.hasFromThem).toBe(false);
      expect(chat?.lastAt).toBeGreaterThan(0);
    });
  });

  describe('activeDmId persistence', () => {
    it('persists the active DM id under an npub-scoped key', () => {
      setCurrentNpubForPersistence('npub1abc');
      activeDmId.set('alice');
      const storage = (globalThis as unknown as { localStorage: Storage }).localStorage;
      expect(storage.getItem('pacto_last_dm_npub_npub1abc')).toBe('alice');
    });
  });

  describe('outbound DM messages', () => {
    it('appends and removes an optimistic outbound message', () => {
      const id = appendPendingOutboundDmMessage('alice', 'hello');
      expect(get(backendDmMessages)['alice']).toHaveLength(1);
      expect(get(backendDmMessages)['alice']?.[0]).toMatchObject({ content: 'hello', mine: true, pending: true });

      removeOutboundDmMessage('alice', id);
      expect(get(backendDmMessages)['alice']).toHaveLength(0);
    });

    it('patches an outbound message by id', () => {
      const id = appendPendingOutboundDmMessage('alice', 'hello');
      patchOutboundDmMessage('alice', id, { failed: true });
      expect(get(backendDmMessages)['alice']?.[0]?.failed).toBe(true);
    });

    it('patches outbound wallet tx by hash', () => {
      backendDmMessages.set({
        alice: [
          { id: 'm1', content: JSON.stringify({ tx_hash: '0xabc' }), at: 1, mine: true } as DmMessage,
        ],
      });
      patchOutboundWalletTxByHash('alice', '0xABC', { pending: false });
      expect(get(backendDmMessages)['alice']?.[0]?.pending).toBe(false);
    });

    it('ignores patch when tx hash is missing or invalid', () => {
      backendDmMessages.set({
        alice: [
          { id: 'm1', content: JSON.stringify({ tx_hash: '0xabc' }), at: 1, mine: true } as DmMessage,
        ],
      });
      patchOutboundWalletTxByHash('alice', '0xwrong', { pending: false });
      expect(get(backendDmMessages)['alice']?.[0]?.pending).toBeUndefined();
      patchOutboundWalletTxByHash('alice', 'not-hex', { pending: false });
      expect(get(backendDmMessages)['alice']?.[0]?.pending).toBeUndefined();
    });
  });

  describe('thread announcements', () => {
    it('appends a local thread announcement', () => {
      appendDmThreadAnnouncement('alice', 'Announcement');
      expect(get(dmThreadAnnouncementsByNpub)['alice']).toHaveLength(1);
      expect(get(dmThreadAnnouncementsByNpub)['alice']?.[0]).toMatchObject({
        content: 'Announcement',
        mine: true,
        is_local_announcement: true,
      });
    });
  });

  describe('deleteDmChat', () => {
    it('removes all chat state for a peer', () => {
      dmChatsByNpub.set({ alice: makeChat('alice', { hasFromMe: true, hasFromThem: true, lastAt: 1 }) });
      backendDmMessages.set({ alice: [{ id: 'm1', content: 'hi', at: 1, mine: false } as DmMessage] });
      messageCountByChat.set({ alice: 5 });
      loadedOffsetByChat.set({ alice: 10 });
      pinnedDmNpubs.set(new Set(['alice']));
      activeDmId.set('alice');
      typingByChat.set({ alice: ['alice'] });
      dmThreadAnnouncementsByNpub.set({
        alice: [{ id: 'ann1', content: 'note', at: 1, mine: true, is_local_announcement: true } as DmMessage],
      });
      lastOpenedDmByTab.set({
        friends: 'alice',
        requests: null,
        pending: null,
      });

      deleteDmChat('alice');

      expect(get(dmChatsByNpub)['alice']).toBeUndefined();
      expect(get(backendDmMessages)['alice']).toBeUndefined();
      expect(get(messageCountByChat)['alice']).toBeUndefined();
      expect(get(loadedOffsetByChat)['alice']).toBeUndefined();
      expect(get(pinnedDmNpubs).has('alice')).toBe(false);
      expect(get(activeDmId)).toBeNull();
      expect(get(typingByChat)['alice']).toBeUndefined();
      expect(get(dmThreadAnnouncementsByNpub)['alice']).toBeUndefined();
      expect(get(lastOpenedDmByTab).friends).toBeNull();
    });
  });

  describe('revertDmChat', () => {
    it('restores chat state, messages, and pinned status from a snapshot', () => {
      const chat = makeChat('alice', { hasFromMe: true, hasFromThem: true, lastAt: 5 });
      const messages = [{ id: 'm1', content: 'hi', at: 1, mine: false } as DmMessage];
      const snapshot: DmChatSnapshot = {
        chatState: chat,
        messages,
        messageCount: 3,
        loadedOffset: 0,
        wasPinned: true,
        wasActive: true,
      };

      revertDmChat('alice', snapshot);

      expect(get(dmChatsByNpub)['alice']).toEqual(chat);
      expect(get(backendDmMessages)['alice']).toEqual(messages);
      expect(get(messageCountByChat)['alice']).toBe(3);
      expect(get(loadedOffsetByChat)['alice']).toBe(0);
      expect(get(pinnedDmNpubs).has('alice')).toBe(true);
      expect(get(activeDmId)).toBe('alice');
    });

    it('does not reselect when wasActive is false', () => {
      activeDmId.set(null);
      revertDmChat('alice', {
        chatState: makeChat('alice', { hasFromMe: true, hasFromThem: true, lastAt: 1 }),
        messages: [],
        messageCount: undefined,
        loadedOffset: undefined,
        wasPinned: false,
        wasActive: false,
      });
      expect(get(activeDmId)).toBeNull();
    });
  });

  describe('relay health', () => {
    it('setRelayEnabledLocally patches enabled on a tracked relay without touching status', () => {
      seedRelayHealth([{ url: 'wss://relay.example', status: 'connected', enabled: true }]);

      setRelayEnabledLocally('wss://relay.example', false);

      expect(get(relayStatusByUrl)['wss://relay.example']).toMatchObject({
        status: 'connected',
        enabled: false,
      });
    });

    it('is a no-op when the relay has never been tracked', () => {
      setRelayEnabledLocally('wss://unknown.example', false);
      expect(get(relayStatusByUrl)['wss://unknown.example']).toBeUndefined();
    });

    it('clears the stalled indicator immediately when a down relay is disabled in Settings', () => {
      seedRelayHealth([{ url: 'wss://relay.example', status: 'disconnected', enabled: true }]);
      lastCatchUpSuccess.set(null);
      dmSyncStatus.set('idle');

      expect(get(dmSyncStatusEffective)).toBe('stalled');

      setRelayEnabledLocally('wss://relay.example', false);

      expect(get(dmSyncStatusEffective)).toBe('behind');
    });

    it('applyRelayStatusChange preserves the enabled flag set by setRelayEnabledLocally', () => {
      seedRelayHealth([{ url: 'wss://relay.example', status: 'connected', enabled: true }]);
      setRelayEnabledLocally('wss://relay.example', false);

      applyRelayStatusChange('wss://relay.example', 'disconnected');

      expect(get(relayStatusByUrl)['wss://relay.example']?.enabled).toBe(false);
    });
  });

  describe('dm pins', () => {
    function seedFriends(npubs: string[]) {
      const chats: Record<string, ReturnType<typeof makeChat>> = {};
      npubs.forEach((npub, i) => {
        chats[npub] = makeChat(npub, { hasFromMe: true, hasFromThem: true, lastAt: 100 + i });
      });
      dmChatsByNpub.set(chats);
    }

    it('pins a mutual friend and rejects requests, pending, and a sixth pin', () => {
      seedFriends(['a', 'b', 'c', 'd', 'e', 'f']);
      dmChatsByNpub.update((m) => ({
        ...m,
        req: makeChat('req', { hasFromMe: false, hasFromThem: true, lastAt: 1 }),
        pend: makeChat('pend', { hasFromMe: true, hasFromThem: false, lastAt: 1 }),
      }));

      expect(isMutualDmFriend('a')).toBe(true);
      expect(isMutualDmFriend('req')).toBe(false);
      expect(pinDmNpub('req')).toEqual({ ok: false, reason: 'not_friend' });
      expect(pinDmNpub('pend')).toEqual({ ok: false, reason: 'not_friend' });

      for (const npub of ['a', 'b', 'c', 'd', 'e']) {
        expect(pinDmNpub(npub)).toEqual({ ok: true });
      }
      expect(canPinDm('f')).toBe(false);
      expect(pinDmNpub('f')).toEqual({ ok: false, reason: 'at_cap' });
      expect(get(pinnedList).map((e) => e.npub)).toHaveLength(DM_PIN_CAP);
      expect(pinDmNpub('a')).toEqual({ ok: false, reason: 'already_pinned' });

      unpinDmNpub('a');
      expect(pinDmNpub('f')).toEqual({ ok: true });
    });

    it('trims non-friends and extras beyond 5, keeping highest lastAt', () => {
      dmChatsByNpub.set({
        a: makeChat('a', { hasFromMe: true, hasFromThem: true, lastAt: 10 }),
        b: makeChat('b', { hasFromMe: true, hasFromThem: true, lastAt: 20 }),
        c: makeChat('c', { hasFromMe: true, hasFromThem: true, lastAt: 30 }),
        d: makeChat('d', { hasFromMe: true, hasFromThem: true, lastAt: 40 }),
        e: makeChat('e', { hasFromMe: true, hasFromThem: true, lastAt: 50 }),
        extra: makeChat('extra', { hasFromMe: true, hasFromThem: true, lastAt: 5 }),
        req: makeChat('req', { hasFromMe: false, hasFromThem: true, lastAt: 99 }),
      });
      pinnedDmNpubs.set(new Set(['req', 'extra', 'a', 'b', 'c', 'd', 'e']));
      expect(trimPinnedDmNpubsToEligible()).toBe(true);
      expect([...get(pinnedDmNpubs)].sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
    });

    it('keeps unknown npubs until chats hydrate, then drops them if not friends', () => {
      pinnedDmNpubs.set(new Set(['ghost', 'a']));
      dmChatsByNpub.set({});
      expect(trimPinnedDmNpubsToEligible()).toBe(false);
      expect(get(pinnedDmNpubs).has('ghost')).toBe(true);

      dmChatsByNpub.set({
        a: makeChat('a', { hasFromMe: true, hasFromThem: true, lastAt: 1 }),
        ghost: makeChat('ghost', { hasFromMe: false, hasFromThem: true, lastAt: 2 }),
      });
      expect(trimPinnedDmNpubsToEligible()).toBe(true);
      expect([...get(pinnedDmNpubs)]).toEqual(['a']);
    });

    it('applies a newer remote snapshot and ignores a stale one', () => {
      seedFriends(['a', 'b']);
      expect(applyRemoteDmPins(['a'], 10)).toBe(true);
      expect([...get(pinnedDmNpubs)]).toEqual(['a']);
      expect(applyRemoteDmPins(['b'], 10)).toBe(false);
      expect([...get(pinnedDmNpubs)]).toEqual(['a']);
      expect(applyRemoteDmPins(['b'], 11)).toBe(true);
      expect([...get(pinnedDmNpubs)]).toEqual(['b']);
    });

    it('keeps the cursor until publish resolves and still accepts a newer remote after failure', async () => {
      seedFriends(['a', 'b']);
      expect(applyRemoteDmPins(['a'], 100)).toBe(true);
      expect(lastAppliedDmPinCreatedAt()).toBe(100);

      let rejectPublish: (err: Error) => void = () => {};
      const pending = new Promise<number>((_resolve, reject) => {
        rejectPublish = reject;
      });
      const { publishDmPins } = await import('../lib/api/dm-pins');
      vi.mocked(publishDmPins).mockReturnValueOnce(pending);

      expect(pinDmNpub('b')).toEqual({ ok: true });
      expect(lastAppliedDmPinCreatedAt()).toBe(100);
      expect(applyRemoteDmPins(['a'], 150)).toBe(false);
      expect(get(pinnedDmNpubs).has('b')).toBe(true);

      rejectPublish(new Error('offline'));
      await vi.waitFor(() => {
        expect(lastAppliedDmPinCreatedAt()).toBe(150);
      });
      expect([...get(pinnedDmNpubs)]).toEqual(['a']);
    });

    it('parses stored pin arrays and ignores junk', () => {
      expect(parseStoredDmPins(null)).toEqual([]);
      expect(parseStoredDmPins('["a","b"]')).toEqual(['a', 'b']);
      expect(parseStoredDmPins('{"no":true}')).toEqual([]);
      expect(parseStoredDmPins('not-json')).toEqual([]);
    });
  });
});
