import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type * as SquadEventsApi from '../api/squad-events';

const mockFetchMsgMetadata = vi.fn();
const mockListSquadEvents = vi.hoisted(() => vi.fn());

vi.mock('../api/nostr', () => ({
  fetchMsgMetadata: (...args: unknown[]) => mockFetchMsgMetadata(...args),
}));
vi.mock('../api/squad-events', async (importOriginal) => ({
  ...(await importOriginal<typeof SquadEventsApi>()),
  listSquadEvents: mockListSquadEvents,
}));
import { get } from 'svelte/store';
import { clearAccountState } from './clear-account-state';
import { setCurrentNpubForPersistence } from '../../stores/persistence-context';
import {
  activeTopNavTab,
  activeView,
  activeSquadId,
  activeChannelId,
  activeHubChannelName,
  lastOpenedSquadId,
  lastOpenedChannelId,
  lastChannelBySquadId,
  lastHubChannelNameBySquadId,
  squadNavOrder,
  showMembersPanel,
  squadGovernanceChannelMode,
  settingsChannelMode,
  squadToolsChannelMode,
  DEFAULT_TOP_NAV_TAB,
} from '../../stores/navigation';
import {
  pinnedDmNpubs,
  applyRemoteDmPins,
  lastAppliedDmPinCreatedAt,
  resetDmPinSyncCursor,
  blockedDmNpubs,
  reportedDmNpubs,
  dmChatsByNpub,
  dmRequestMetaByNpub,
  dmMessagePolicy,
  activeDmId,
  lastOpenedDmByTab,
  walletSidebarOpen,
  composingNewChat,
  activeDmTab,
  dmSendError,
  dmThreadAnnouncementsByNpub,
  deletingDmNpubs,
  type DmChatState,
  type DmMessage,
} from '../../stores/dm';
import { deferredSquadRosterKeyParentIds } from '../squad/squad-roster-key-choice';
import {
  acceptedSquadInviteIds,
  declinedSquadInviteIds,
  acceptedChannelInviteMessageIds,
  declinedChannelInviteMessageIds,
  declinedWalletTxRequestMessageIds,
  acceptedWalletPeerInfoRequestMessageIds,
  declinedWalletPeerInfoRequestMessageIds,
  reciprocatedWalletPeerInfoRequestIds,
} from '../../stores/invite-decisions';
import { joiningWelcomeGroupIds } from '../invites/pending-welcomes-store';
import { squads, ungroupedChannels, channelMessages, type Channel, type Squad } from '../../stores/squads';
import { recentEmojisStore, type EmojiEntry } from '../../stores/emojis';
import { unreadCountsByChat } from '../../stores/unread';
import { profiles } from '../../stores/profiles';
import { usernameState } from '../../stores/username';
import { peerUsernameClaims } from '../../stores/peer-username';
import { requestLinkPreview } from '../messaging/link-preview';
import { squadEventRowsForCards } from '../squad/squad-event-card-replica';
import {
  evmDashGasCacheKey,
  fetchEvmDashGasCached,
  getCachedEvmDashGas,
  setCachedEvmDashGas,
  type EvmDashGasSnapshot,
} from '../wallet/evm-dash-gas-cache';

describe('clearAccountState', () => {
  let storage: Map<string, string>;

  beforeEach(() => {
    storage = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v),
      removeItem: (k: string) => storage.delete(k),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setCurrentNpubForPersistence(null);
    squads.set([]);
    ungroupedChannels.set([]);
    channelMessages.set({});
    pinnedDmNpubs.set(new Set());
    resetDmPinSyncCursor();
    blockedDmNpubs.set(new Set());
    reportedDmNpubs.set(new Set());
    dmRequestMetaByNpub.set({});
    dmMessagePolicy.set('everyone');
    dmChatsByNpub.set({});
    activeDmId.set(null);
    lastOpenedDmByTab.set({ friends: null, requests: null, pending: null });
    lastOpenedSquadId.set(null);
    lastOpenedChannelId.set(null);
    lastChannelBySquadId.set({});
    lastHubChannelNameBySquadId.set({});
    activeSquadId.set(null);
    activeChannelId.set(null);
    activeHubChannelName.set(null);
    acceptedSquadInviteIds.set([]);
    declinedSquadInviteIds.set([]);
    acceptedChannelInviteMessageIds.set([]);
    declinedChannelInviteMessageIds.set([]);
    declinedWalletTxRequestMessageIds.set([]);
    acceptedWalletPeerInfoRequestMessageIds.set([]);
    declinedWalletPeerInfoRequestMessageIds.set([]);
    reciprocatedWalletPeerInfoRequestIds.set([]);
    activeTopNavTab.set(DEFAULT_TOP_NAV_TAB);
    activeDmTab.set('friends');
    activeView.set('hub');
    squadGovernanceChannelMode.set('status');
    showMembersPanel.set(false);
    walletSidebarOpen.set(false);
    composingNewChat.set(false);
    dmSendError.set(null);
    dmThreadAnnouncementsByNpub.set({});
    unreadCountsByChat.set({});
    recentEmojisStore.set([]);
  });

  it('removes npub-scoped localStorage keys when npub is provided', () => {
    const npub = 'npub1abcdef';
    storage.set(`pacto_last_dm_npub_${npub}`, 'value');
    storage.set(`pacto_pinned_dm_npubs_${npub}`, 'value');
    storage.set(`pacto_wallet_ui_enabled_chains_v1_${npub}`, 'value');
    storage.set(`pacto_profile_wallet_network_filter_${npub}`, 'arbitrum');
    storage.set(`pacto_locale_v1_${npub}`, 'es');
    storage.set(`pacto_squad_nav_order_${npub}`, '["s1"]');
    storage.set(`pacto_mutiny_process_tx_v1_${npub}`, '{"p1":{}}');
    storage.set('unrelated_key', 'keep');

    clearAccountState(npub);

    expect(storage.has(`pacto_last_dm_npub_${npub}`)).toBe(false);
    expect(storage.has(`pacto_pinned_dm_npubs_${npub}`)).toBe(false);
    expect(storage.has(`pacto_wallet_ui_enabled_chains_v1_${npub}`)).toBe(false);
    expect(storage.has(`pacto_profile_wallet_network_filter_${npub}`)).toBe(false);
    expect(storage.has(`pacto_locale_v1_${npub}`)).toBe(false);
    expect(storage.has(`pacto_squad_nav_order_${npub}`)).toBe(false);
    expect(storage.has(`pacto_mutiny_process_tx_v1_${npub}`)).toBe(false);
    expect(storage.get('unrelated_key')).toBe('keep');
  });

  it('does not remove localStorage keys when npub is omitted', () => {
    const npub = 'npub1abcdef';
    storage.set(`pacto_last_dm_npub_${npub}`, 'value');
    clearAccountState();
    expect(storage.get(`pacto_last_dm_npub_${npub}`)).toBe('value');
  });

  it('resets navigation stores to defaults', () => {
    activeSquadId.set('squad-1');
    activeChannelId.set('channel-1');
    activeHubChannelName.set('hub-1');
    activeView.set('profile');
    activeTopNavTab.set('dms');
    squadGovernanceChannelMode.set('treasury');
    settingsChannelMode.set('network');
    squadToolsChannelMode.set('docs');
    showMembersPanel.set(true);
    squadNavOrder.set(['squad-1', 'squad-2']);

    clearAccountState('npub1abcdef');

    expect(get(activeSquadId)).toBeNull();
    expect(get(activeChannelId)).toBeNull();
    expect(get(activeHubChannelName)).toBeNull();
    expect(get(activeView)).toBe('hub');
    expect(get(activeTopNavTab)).toBe(DEFAULT_TOP_NAV_TAB);
    expect(get(squadGovernanceChannelMode)).toBe('status');
    expect(get(settingsChannelMode)).toBe('you');
    expect(get(squadToolsChannelMode)).toBe('polls');
    expect(get(showMembersPanel)).toBe(false);
    expect(get(squadNavOrder)).toEqual([]);
  });

  it('resets DM stores to defaults', () => {
    const chatState: DmChatState = {
      npub: 'npub1',
      hasFromMe: true,
      hasFromThem: false,
      lastAt: 1,
    };
    profiles.set({ npub1: { id: 'npub1', name: 'Alice' } as never });
    pinnedDmNpubs.set(new Set(['npub1']));
    applyRemoteDmPins(['npub1'], 99);
    blockedDmNpubs.set(new Set(['npub2']));
    reportedDmNpubs.set(new Set(['npub2']));
    dmRequestMetaByNpub.set({ npub2: { firstSeenAt: 1, tier: 'spam', verifiedUsername: false, sharesSquad: false } });
    dmMessagePolicy.set('nobody');
    dmChatsByNpub.set({ npub1: chatState });
    activeDmId.set('npub1');
    activeDmTab.set('requests');
    composingNewChat.set(true);
    dmSendError.set('boom');
    dmThreadAnnouncementsByNpub.set({ npub1: [] });
    deletingDmNpubs.set(new Set(['npub1']));
    deferredSquadRosterKeyParentIds.set(['squad-1']);

    clearAccountState('npub1abcdef');

    expect(get(profiles)).toEqual({});
    expect(get(pinnedDmNpubs).size).toBe(0);
    expect(lastAppliedDmPinCreatedAt()).toBe(0);
    expect(get(blockedDmNpubs).size).toBe(0);
    expect(get(reportedDmNpubs).size).toBe(0);
    expect(get(dmRequestMetaByNpub)).toEqual({});
    expect(get(dmMessagePolicy)).toBe('everyone');
    expect(get(dmChatsByNpub)).toEqual({});
    expect(get(activeDmId)).toBeNull();
    expect(get(activeDmTab)).toBe('friends');
    expect(get(composingNewChat)).toBe(false);
    expect(get(dmSendError)).toBeNull();
    expect(get(dmThreadAnnouncementsByNpub)).toEqual({});
    expect(get(deletingDmNpubs).size).toBe(0);
    expect(get(deferredSquadRosterKeyParentIds)).toEqual([]);
  });

  it('resets invite decision stores to defaults', () => {
    acceptedSquadInviteIds.set(['invite-1']);
    declinedSquadInviteIds.set(['invite-2']);
    acceptedChannelInviteMessageIds.set(['msg-1']);
    declinedChannelInviteMessageIds.set(['msg-2']);
    declinedWalletTxRequestMessageIds.set(['msg-3']);
    acceptedWalletPeerInfoRequestMessageIds.set(['msg-4']);
    declinedWalletPeerInfoRequestMessageIds.set(['msg-5']);
    reciprocatedWalletPeerInfoRequestIds.set(['rid-1']);

    clearAccountState('npub1abcdef');

    expect(get(acceptedSquadInviteIds)).toEqual([]);
    expect(get(declinedSquadInviteIds)).toEqual([]);
    expect(get(acceptedChannelInviteMessageIds)).toEqual([]);
    expect(get(declinedChannelInviteMessageIds)).toEqual([]);
    expect(get(declinedWalletTxRequestMessageIds)).toEqual([]);
    expect(get(acceptedWalletPeerInfoRequestMessageIds)).toEqual([]);
    expect(get(declinedWalletPeerInfoRequestMessageIds)).toEqual([]);
    expect(get(reciprocatedWalletPeerInfoRequestIds)).toEqual([]);
  });

  it('resets in-flight pending-welcome join state', () => {
    joiningWelcomeGroupIds.set(['group-1']);
    clearAccountState('npub1abcdef');
    expect(get(joiningWelcomeGroupIds)).toEqual([]);
  });

  it('resets unread state stores', () => {
    unreadCountsByChat.set({ npub1: 1 });

    clearAccountState('npub1abcdef');

    expect(get(unreadCountsByChat)).toEqual({});
  });

  it('resets squads and recent emoji stores', () => {
    const squad: Squad = {
      id: 's1',
      name: 'S',
      channels: [],
      kind: 'squad',
      createdAt: 1,
      updatedAt: 1,
    };
    const channel: Channel = { name: 'c', groupId: 'c1', order: 0 };
    const emoji: EmojiEntry = { emoji: '😀', name: 'grinning' };
    squads.set([squad]);
    ungroupedChannels.set([channel]);
    channelMessages.set({ s1: [] });
    recentEmojisStore.set([emoji]);

    clearAccountState('npub1abcdef');

    expect(get(squads)).toEqual([]);
    expect(get(ungroupedChannels)).toEqual([]);
    expect(get(channelMessages)).toEqual({});
    expect(get(recentEmojisStore)).toEqual([]);
  });

  it('resets link-preview dedupe tracking so a message can be re-requested after logout', () => {
    mockFetchMsgMetadata.mockClear();
    mockFetchMsgMetadata.mockResolvedValue(true);
    const message: DmMessage = {
      id: 'preview-msg-1',
      content: 'check https://example.com out',
      at: 1,
      mine: false,
    };

    requestLinkPreview('chat1', message);
    expect(mockFetchMsgMetadata).toHaveBeenCalledTimes(1);

    // Re-requesting the same message id before logout is deduped.
    requestLinkPreview('chat1', message);
    expect(mockFetchMsgMetadata).toHaveBeenCalledTimes(1);

    clearAccountState('npub1abcdef');

    // clearAccountState must call clearLinkPreviewRequests() so the dedupe set is reset
    // and the same message id can be re-requested for the next account.
    requestLinkPreview('chat1', message);
    expect(mockFetchMsgMetadata).toHaveBeenCalledTimes(2);
  });

  it('drops cached event card rows so the next account reads its own replica', async () => {
    mockListSquadEvents.mockReset().mockResolvedValue([]);
    await squadEventRowsForCards('parent-1', 0);
    await squadEventRowsForCards('parent-1', 0);
    expect(mockListSquadEvents).toHaveBeenCalledTimes(1);

    clearAccountState('npub1abcdef');

    await squadEventRowsForCards('parent-1', 0);
    expect(mockListSquadEvents).toHaveBeenCalledTimes(2);
  });

  it('drops cached EVM dash gas so the next account fetches its own rows', async () => {
    const key = evmDashGasCacheKey('sepolia');
    const snapshot: EvmDashGasSnapshot = {
      rows: [],
      poolWei: '1000000000000000000',
      poolError: '',
    };
    setCachedEvmDashGas(key, snapshot);
    expect(getCachedEvmDashGas(key)).toEqual(snapshot);

    const fetcher = vi.fn(async () => snapshot);
    await fetchEvmDashGasCached(key, fetcher);
    expect(fetcher).not.toHaveBeenCalled();

    clearAccountState('npub1abcdef');

    expect(getCachedEvmDashGas(key)).toBeNull();
    await fetchEvmDashGasCached(key, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('drops the shown username from the previous account', () => {
    usernameState.set({
      npub: 'npub1abcdef',
      status: 'ready',
      cached: null,
      record: {
        name: 'alice',
        evmAddress: '0x1111111111111111111111111111111111111111',
        pendingAddress: '0x0000000000000000000000000000000000000000',
        tokenId: '1',
      },
      pendingTransfer: false,
      activeEvm: null,
      busy: false,
      error: null,
    });
    peerUsernameClaims.set({ npub1peer: { name: 'bob' } });

    clearAccountState('npub1abcdef');

    expect(get(usernameState)).toMatchObject({ npub: null, record: null, status: 'idle' });
    expect(get(peerUsernameClaims)).toEqual({});
  });
});
