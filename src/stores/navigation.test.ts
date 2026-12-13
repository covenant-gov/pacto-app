import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { get } from 'svelte/store';
import { catchUpDrawerOpen } from './catch-up';
import {
  activeTopNavTab,
  DEFAULT_TOP_NAV_TAB,
  TOP_NAV_SPACES,
  accountDestination,
  openAccountWallet,
  activeSquadId,
  activeChannelId,
  activeHubChannelName,
  activeView,
  squadGovernanceChannelMode,
  SQUAD_GOVERNANCE_MODE_PREFIX,
  parseSquadGovernanceChannelMode,
  settingsChannelMode,
  SETTINGS_CHANNEL_MODE_PREFIX,
  parseSettingsChannelMode,
  parseSquadToolsChannelMode,
  squadToolsChannelMode,
  TOOLS_CHANNEL_MODE_PREFIX,
  squadSettingsRpcFocusNonce,
  focusSquadSettingsRpcEditor,
  squadSettingsBundlerFocusNonce,
  focusSquadSettingsBundlerEditor,
  consumeSquadSettingsBundlerFocus,
  resetSquadSettingsBundlerFocusConsumption,
  squadSettingsNetworkFocusNonce,
  squadSettingsNetworkFocusSlot,
  focusSquadSettingsNetworkEditor,
  profileUsernameFocusNonce,
  focusProfileUsername,
  consumeProfileUsernameFocus,
  resetProfileUsernameFocusConsumption,
  openAccountProfile,
  openAccountSettings,
  openCatchUpFullView,
  showMembersPanel,
  lastOpenedSquadId,
  lastOpenedChannelId,
  lastChannelBySquadId,
  lastHubChannelNameBySquadId,
  squadNavOrder,
  LAST_SQUAD_ID_PREFIX,
  LAST_CHANNEL_ID_PREFIX,
  LAST_CHANNEL_BY_SQUAD_PREFIX,
  LAST_HUB_CHANNEL_NAME_BY_SQUAD_PREFIX,
  SQUAD_NAV_ORDER_PREFIX,
  dashboardPollReplicaNonceByParentId,
  squadAllowlistNonceByParentId,
  squadTrackedTokensNonceByParentId,
  governanceProcessNonceByParentId,
  bumpGovernanceProcessNonce,
  joinInboxMetaNonceBySquadId,
} from './navigation';
import { setCurrentNpubForPersistence } from './persistence-context';
import { parseSquadNavOrder } from '../lib/squad/squad-nav-order';
import { squads, type Squad } from './squads';

const testSquad: Squad = {
  id: 'squad-fallback',
  name: 'Fallback',
  channels: [],
  kind: 'squad',
  createdAt: 0,
  updatedAt: 0,
};

function mockStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  } as Storage);
  return store;
}

describe('navigation', () => {
  let storage: Map<string, string>;

  beforeEach(() => {
    storage = mockStorage();
  });

  afterEach(() => {
    activeTopNavTab.set(DEFAULT_TOP_NAV_TAB);
    accountDestination.set(null);
    activeSquadId.set(null);
    activeChannelId.set(null);
    activeHubChannelName.set(null);
    activeView.set('hub');
    squadGovernanceChannelMode.set('status');
    settingsChannelMode.set('you');
    squadToolsChannelMode.set('polls');
    squadSettingsRpcFocusNonce.set(0);
    squadSettingsBundlerFocusNonce.set(0);
    resetSquadSettingsBundlerFocusConsumption();
    squadSettingsNetworkFocusNonce.set(0);
    squadSettingsNetworkFocusSlot.set('primary');
    profileUsernameFocusNonce.set(0);
    resetProfileUsernameFocusConsumption();
    showMembersPanel.set(false);
    squads.set([]);
    lastOpenedSquadId.set(null);
    lastOpenedChannelId.set(null);
    lastChannelBySquadId.set({});
    lastHubChannelNameBySquadId.set({});
    squadNavOrder.set([]);
    dashboardPollReplicaNonceByParentId.set({});
    squadAllowlistNonceByParentId.set({});
    squadTrackedTokensNonceByParentId.set({});
    governanceProcessNonceByParentId.set({});
    joinInboxMetaNonceBySquadId.set({});
    setCurrentNpubForPersistence(null);
    vi.unstubAllGlobals();
  });

  it('has expected initial values', () => {
    expect(TOP_NAV_SPACES).toEqual(['dms', 'squads', 'commons']);
    expect(TOP_NAV_SPACES).not.toContain('catchup');
    expect(get(activeTopNavTab)).toBe('squads');
    expect(get(activeSquadId)).toBeNull();
    expect(get(activeChannelId)).toBeNull();
    expect(get(activeHubChannelName)).toBeNull();
    expect(get(activeView)).toBe('hub');
    expect(get(squadGovernanceChannelMode)).toBe('status');
    expect(get(settingsChannelMode)).toBe('you');
    expect(get(squadToolsChannelMode)).toBe('polls');
    expect(get(showMembersPanel)).toBe(false);
  });

  it('parses known squad dashboard channel modes', () => {
    expect(parseSquadGovernanceChannelMode('status')).toBe('status');
    expect(parseSquadGovernanceChannelMode('governance')).toBe('governance');
    expect(parseSquadGovernanceChannelMode('treasury')).toBe('treasury');
    expect(parseSquadGovernanceChannelMode('crew')).toBe('crew');
    expect(parseSquadGovernanceChannelMode('settings')).toBe('status');
  });

  it('resets unknown squad dashboard modes to status', () => {
    expect(parseSquadGovernanceChannelMode(null)).toBe('status');
    expect(parseSquadGovernanceChannelMode('')).toBe('status');
    expect(parseSquadGovernanceChannelMode('nope')).toBe('status');
    expect(parseSquadGovernanceChannelMode('polls')).toBe('status');
    expect(parseSquadGovernanceChannelMode('modules')).toBe('status');
    expect(parseSquadGovernanceChannelMode('stickers')).toBe('status');
    expect(parseSquadGovernanceChannelMode('roles')).toBe('status');
  });

  it('persists squad dashboard channel mode under an npub-scoped key', () => {
    setCurrentNpubForPersistence('npub1abc');
    squadGovernanceChannelMode.set('treasury');
    expect(storage.get(`${SQUAD_GOVERNANCE_MODE_PREFIX}_npub1abc`)).toBe('treasury');
  });

  it('parses known settings channel modes and resets unknown values to you', () => {
    expect(parseSettingsChannelMode('you')).toBe('you');
    expect(parseSettingsChannelMode('about')).toBe('about');
    expect(parseSettingsChannelMode('us')).toBe('about');
    expect(parseSettingsChannelMode('access')).toBe('you');
    expect(parseSettingsChannelMode('network')).toBe('network');
    expect(parseSettingsChannelMode('personal')).toBe('you');
    expect(parseSettingsChannelMode('squad')).toBe('you');
    expect(parseSettingsChannelMode(null)).toBe('you');
    expect(parseSettingsChannelMode('')).toBe('you');
    expect(parseSettingsChannelMode('settings')).toBe('you');
  });

  it('persists settings channel mode under an npub-scoped key', () => {
    setCurrentNpubForPersistence('npub1abc');
    settingsChannelMode.set('network');
    expect(storage.get(`${SETTINGS_CHANNEL_MODE_PREFIX}_npub1abc`)).toBe('network');
  });

  it('parses known board channel modes and resets unknown values to polls', () => {
    expect(parseSquadToolsChannelMode('polls')).toBe('polls');
    expect(parseSquadToolsChannelMode('events')).toBe('events');
    expect(parseSquadToolsChannelMode('docs')).toBe('docs');
    expect(parseSquadToolsChannelMode('stickers')).toBe('stickers');
    expect(parseSquadToolsChannelMode(null)).toBe('polls');
    expect(parseSquadToolsChannelMode('')).toBe('polls');
    expect(parseSquadToolsChannelMode('tools')).toBe('polls');
  });

  it('persists board channel mode under an npub-scoped key', () => {
    setCurrentNpubForPersistence('npub1abc');
    squadToolsChannelMode.set('docs');
    expect(storage.get(`${TOOLS_CHANNEL_MODE_PREFIX}_npub1abc`)).toBe('docs');
  });

  it('persists last opened squad and channel ids', () => {
    setCurrentNpubForPersistence('npub1abc');
    lastOpenedSquadId.set('squad-1');
    lastOpenedChannelId.set('channel-1');
    expect(storage.get(`${LAST_SQUAD_ID_PREFIX}_npub1abc`)).toBe('squad-1');
    expect(storage.get(`${LAST_CHANNEL_ID_PREFIX}_npub1abc`)).toBe('channel-1');
  });

  it('removes squad and channel keys when set to null', () => {
    setCurrentNpubForPersistence('npub1abc');
    lastOpenedSquadId.set('squad-1');
    lastOpenedChannelId.set('channel-1');
    expect(storage.get(`${LAST_SQUAD_ID_PREFIX}_npub1abc`)).toBe('squad-1');
    expect(storage.get(`${LAST_CHANNEL_ID_PREFIX}_npub1abc`)).toBe('channel-1');
    lastOpenedSquadId.set(null);
    lastOpenedChannelId.set(null);
    expect(storage.has(`${LAST_SQUAD_ID_PREFIX}_npub1abc`)).toBe(false);
    expect(storage.has(`${LAST_CHANNEL_ID_PREFIX}_npub1abc`)).toBe(false);
  });

  it('persists last channel maps by squad', () => {
    setCurrentNpubForPersistence('npub1abc');
    lastChannelBySquadId.set({ s1: 'c1' });
    lastHubChannelNameBySquadId.set({ s1: 'announcements' });
    expect(JSON.parse(storage.get(`${LAST_CHANNEL_BY_SQUAD_PREFIX}_npub1abc`) ?? '{}')).toEqual({ s1: 'c1' });
    expect(JSON.parse(storage.get(`${LAST_HUB_CHANNEL_NAME_BY_SQUAD_PREFIX}_npub1abc`) ?? '{}')).toEqual({
      s1: 'announcements',
    });
  });

  it('persists squad nav order under an npub-scoped key', () => {
    setCurrentNpubForPersistence('npub1abc');
    squadNavOrder.set(['s2', 's1']);
    expect(JSON.parse(storage.get(`${SQUAD_NAV_ORDER_PREFIX}_npub1abc`) ?? '[]')).toEqual(['s2', 's1']);
  });

  it('parseSquadNavOrder treats corrupt storage as empty', () => {
    expect(parseSquadNavOrder('{bad')).toEqual([]);
    expect(parseSquadNavOrder('[1,2]')).toEqual([]);
  });

  it('does not leak squad nav order across accounts', () => {
    setCurrentNpubForPersistence('npub1a');
    squadNavOrder.set(['only-a']);
    expect(JSON.parse(storage.get(`${SQUAD_NAV_ORDER_PREFIX}_npub1a`) ?? '[]')).toEqual(['only-a']);
    setCurrentNpubForPersistence('npub1b');
    squadNavOrder.set(['only-b']);
    expect(JSON.parse(storage.get(`${SQUAD_NAV_ORDER_PREFIX}_npub1b`) ?? '[]')).toEqual(['only-b']);
    expect(JSON.parse(storage.get(`${SQUAD_NAV_ORDER_PREFIX}_npub1a`) ?? '[]')).toEqual(['only-a']);
  });

  it('skips persistence when no npub is set', () => {
    squadGovernanceChannelMode.set('crew');
    expect(storage.size).toBe(0);
  });

  it('bumps the dashboard poll replica nonce', () => {
    dashboardPollReplicaNonceByParentId.set({ p1: 1 });
    expect(get(dashboardPollReplicaNonceByParentId)).toEqual({ p1: 1 });
  });

  it('focusSquadSettingsRpcEditor opens #settings in network mode and bumps the RPC focus nonce', () => {
    squadGovernanceChannelMode.set('governance');
    settingsChannelMode.set('you');
    expect(get(squadSettingsRpcFocusNonce)).toBe(0);
    focusSquadSettingsRpcEditor();
    expect(get(activeChannelId)).toBe('__squad_settings__');
    expect(get(settingsChannelMode)).toBe('network');
    expect(get(squadGovernanceChannelMode)).toBe('governance');
    expect(get(squadSettingsRpcFocusNonce)).toBe(1);
    focusSquadSettingsRpcEditor();
    expect(get(squadSettingsRpcFocusNonce)).toBe(2);
  });

  it('focusSquadSettingsNetworkEditor opens #settings in network mode and bumps the network focus nonce', () => {
    squadGovernanceChannelMode.set('governance');
    settingsChannelMode.set('you');
    expect(get(squadSettingsNetworkFocusNonce)).toBe(0);
    focusSquadSettingsNetworkEditor('practice');
    expect(get(activeChannelId)).toBe('__squad_settings__');
    expect(get(settingsChannelMode)).toBe('network');
    expect(get(squadSettingsNetworkFocusSlot)).toBe('practice');
    expect(get(squadGovernanceChannelMode)).toBe('governance');
    expect(get(squadSettingsNetworkFocusNonce)).toBe(1);
    focusSquadSettingsNetworkEditor();
    expect(get(squadSettingsNetworkFocusNonce)).toBe(2);
  });

  it('focusSquadSettingsBundlerEditor opens #settings → Network and bumps the bundler focus nonce', () => {
    squads.set([testSquad]);
    activeTopNavTab.set('commons');
    activeView.set('profile');
    lastOpenedSquadId.set('squad-fallback');
    settingsChannelMode.set('you');
    expect(get(squadSettingsBundlerFocusNonce)).toBe(0);
    focusSquadSettingsBundlerEditor();
    expect(get(activeTopNavTab)).toBe('squads');
    expect(get(activeView)).toBe('hub');
    expect(get(activeSquadId)).toBe('squad-fallback');
    expect(get(activeChannelId)).toBe('__squad_settings__');
    expect(get(settingsChannelMode)).toBe('network');
    expect(get(squadSettingsBundlerFocusNonce)).toBe(1);
    focusSquadSettingsBundlerEditor();
    expect(get(squadSettingsBundlerFocusNonce)).toBe(2);
  });

  it('focusSquadSettingsBundlerEditor no-ops when no squad is available', () => {
    squads.set([]);
    activeTopNavTab.set('commons');
    activeView.set('profile');
    lastOpenedSquadId.set('stale-id');
    settingsChannelMode.set('you');
    focusSquadSettingsBundlerEditor();
    expect(get(activeTopNavTab)).toBe('commons');
    expect(get(activeView)).toBe('profile');
    expect(get(activeChannelId)).toBeNull();
    expect(get(squadSettingsBundlerFocusNonce)).toBe(0);
  });

  it('consumeSquadSettingsBundlerFocus only returns true once per bump', () => {
    squads.set([testSquad]);
    resetSquadSettingsBundlerFocusConsumption();
    expect(consumeSquadSettingsBundlerFocus()).toBe(false);
    focusSquadSettingsBundlerEditor();
    expect(consumeSquadSettingsBundlerFocus()).toBe(true);
    expect(consumeSquadSettingsBundlerFocus()).toBe(false);
    focusSquadSettingsBundlerEditor();
    expect(consumeSquadSettingsBundlerFocus()).toBe(true);
  });

  it('bumpGovernanceProcessNonce increments per parent and ignores blank ids', () => {
    bumpGovernanceProcessNonce('  p1  ');
    bumpGovernanceProcessNonce('p1');
    bumpGovernanceProcessNonce('');
    bumpGovernanceProcessNonce('   ');
    expect(get(governanceProcessNonceByParentId)).toEqual({ p1: 2 });
  });

  it('openAccountProfile and openAccountSettings clear hub selection', () => {
    activeView.set('hub');
    activeChannelId.set('some-channel');
    activeHubChannelName.set('general');
    openAccountProfile();
    expect(get(activeView)).toBe('profile');
    expect(get(accountDestination)).toBe('profile');
    expect(get(activeChannelId)).toBeNull();
    expect(get(activeHubChannelName)).toBeNull();
    activeChannelId.set('other');
    activeHubChannelName.set('tools');
    openAccountSettings();
    expect(get(accountDestination)).toBe('settings');
    expect(get(activeView)).toBe('settings');
    expect(get(activeChannelId)).toBeNull();
    expect(get(activeHubChannelName)).toBeNull();
  });

  it('openAccountWallet opens the wallet view', () => {
    activeView.set('hub');
    activeChannelId.set('some-channel');
    activeHubChannelName.set('general');
    openAccountWallet();
    expect(get(activeView)).toBe('wallet');
    expect(get(accountDestination)).toBe('wallet');
    expect(get(activeChannelId)).toBeNull();
    expect(get(activeHubChannelName)).toBeNull();
    openAccountSettings('security');
    expect(get(activeView)).toBe('settings');
    expect(get(accountDestination)).toBe('security');
  });

  it('focusProfileUsername opens profile and bumps the username focus nonce', () => {
    activeView.set('hub');
    activeChannelId.set('some-channel');
    activeHubChannelName.set('general');
    expect(get(profileUsernameFocusNonce)).toBe(0);
    focusProfileUsername();
    expect(get(activeView)).toBe('profile');
    expect(get(activeChannelId)).toBeNull();
    expect(get(activeHubChannelName)).toBeNull();
    expect(get(profileUsernameFocusNonce)).toBe(1);
    focusProfileUsername();
    expect(get(profileUsernameFocusNonce)).toBe(2);
  });

  it('openCatchUpFullView closes the drawer and is not a top-nav space', () => {
    catchUpDrawerOpen.set(true);
    activeView.set('hub');
    openCatchUpFullView();
    expect(get(catchUpDrawerOpen)).toBe(false);
    expect(get(activeView)).toBe('catch-up');
    expect(TOP_NAV_SPACES).not.toContain('catchup');
  });

  it('consumeProfileUsernameFocus only returns true once per bump', () => {
    resetProfileUsernameFocusConsumption();
    profileUsernameFocusNonce.set(0);
    expect(consumeProfileUsernameFocus()).toBe(false);
    focusProfileUsername();
    expect(consumeProfileUsernameFocus()).toBe(true);
    expect(consumeProfileUsernameFocus()).toBe(false);
    focusProfileUsername();
    expect(consumeProfileUsernameFocus()).toBe(true);
  });
});
