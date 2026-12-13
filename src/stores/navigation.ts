import { get, writable } from 'svelte/store';
import { SETTINGS_CHANNEL_ID } from '../lib/squad/hub-channel-names';
import type { SquadNetworkSlot } from '../lib/squad/squad-network';
import { closeCatchUpDrawer, focusCatchUpBell } from './catch-up';
import { persistenceKey } from './persistence-context';
import { squads } from './squads';

export type TopNavTab = 'commons' | 'dms' | 'squads';
/** Icon order in the top bar. Shortcuts are ⌘1 DMs, ⌘2 Squads, ⌘3 Commons. */
export const TOP_NAV_SPACES: readonly TopNavTab[] = ['dms', 'squads', 'commons'];
export const DEFAULT_TOP_NAV_TAB: TopNavTab = 'squads';
export const activeTopNavTab = writable<TopNavTab>(DEFAULT_TOP_NAV_TAB);

export const activeSquadId = writable<string | null>(null);
export const activeChannelId = writable<string | null>(null);
/** Disambiguates the selected hub row when multiple channels share one MLS group id. */
export const activeHubChannelName = writable<string | null>(null);

export type ViewType = 'hub' | 'profile' | 'wallet' | 'settings' | 'catch-up';
export const activeView = writable<ViewType>('hub');

/** Which account surface the avatar menu opened. */
export type AccountDestination = 'profile' | 'wallet' | 'settings' | 'security';
export const accountDestination = writable<AccountDestination | null>(null);

function clearHubSelectionForAccountView() {
  activeChannelId.set(null);
  activeHubChannelName.set(null);
}

export function openAccountProfile() {
  clearHubSelectionForAccountView();
  accountDestination.set('profile');
  activeView.set('profile');
}

export function openAccountWallet() {
  clearHubSelectionForAccountView();
  accountDestination.set('wallet');
  activeView.set('wallet');
}

export function openAccountSettings(destination: 'settings' | 'security' = 'settings') {
  clearHubSelectionForAccountView();
  accountDestination.set(destination);
  activeView.set('settings');
}

/** Full Catch up list in the main pane. Not a top-nav space. */
export function openCatchUpFullView() {
  closeCatchUpDrawer();
  accountDestination.set(null);
  activeView.set('catch-up');
  focusCatchUpBell();
}

/** #governance segmented mode; unknown persisted values reset to `status`. */
export type SquadGovernanceChannelMode =
  | 'status'
  | 'governance'
  | 'treasury'
  | 'crew';

export const SQUAD_GOVERNANCE_MODE_PREFIX = 'pacto_squad_governance_mode';

export function parseSquadGovernanceChannelMode(raw: string | null): SquadGovernanceChannelMode {
  const v = raw?.trim();
  if (v === 'status' || v === 'governance' || v === 'treasury' || v === 'crew') {
    return v;
  }
  return 'status';
}

export const squadGovernanceChannelMode = writable<SquadGovernanceChannelMode>('status');

/** #settings segmented mode; unknown persisted values reset to `you`. */
export const SETTINGS_CHANNEL_MODES = ['you', 'about', 'network'] as const;
export type SettingsChannelMode = (typeof SETTINGS_CHANNEL_MODES)[number];

export const SETTINGS_CHANNEL_MODE_PREFIX = 'pacto_settings_channel_mode';

export function parseSettingsChannelMode(raw: string | null): SettingsChannelMode {
  const v = raw?.trim();
  if (v === 'personal' || v === 'you') return 'you';
  if (v === 'us') return 'about';
  if (v === 'about' || v === 'network') return v;
  return 'you';
}

export const settingsChannelMode = writable<SettingsChannelMode>('you');

/** #tools segmented mode; unknown persisted values reset to `polls`. */
export const TOOLS_CHANNEL_MODES = ['polls', 'events', 'docs', 'stickers'] as const;
export type SquadToolsChannelMode = (typeof TOOLS_CHANNEL_MODES)[number];

export const TOOLS_CHANNEL_MODE_PREFIX = 'pacto_squad_tools_mode';

export function parseSquadToolsChannelMode(raw: string | null): SquadToolsChannelMode {
  const v = raw?.trim();
  if (v === 'polls' || v === 'events' || v === 'docs' || v === 'stickers') return v;
  return 'polls';
}

export const squadToolsChannelMode = writable<SquadToolsChannelMode>('polls');

function openSquadSettingsChannel(mode?: SettingsChannelMode) {
  const squadId = get(activeSquadId);
  activeChannelId.set(SETTINGS_CHANNEL_ID);
  activeHubChannelName.set(null);
  activeView.set('hub');
  if (mode) settingsChannelMode.set(mode);
  if (!squadId) return;
  lastChannelBySquadId.update((m) => ({ ...m, [squadId]: SETTINGS_CHANNEL_ID }));
  lastHubChannelNameBySquadId.update((m) => {
    const next = { ...m };
    delete next[squadId];
    return next;
  });
}

/** Bumped to open #settings → Add custom RPC after a dashboard RPC read failure. */
export const squadSettingsRpcFocusNonce = writable(0);

export function focusSquadSettingsRpcEditor() {
  openSquadSettingsChannel('network');
  squadSettingsRpcFocusNonce.update((n) => n + 1);
}

/** Bumped to open #settings → Sponsored gas (Pimlico) after a username-claim bundler warning. */
export const squadSettingsBundlerFocusNonce = writable(0);

/** Survives SquadEndpointsPanel remount so scroll/edit only runs when the nonce advances. */
let lastConsumedSquadSettingsBundlerFocusNonce = 0;

/** Returns true once per nonce bump (safe across component remounts). */
export function consumeSquadSettingsBundlerFocus(): boolean {
  const nonce = get(squadSettingsBundlerFocusNonce);
  if (nonce <= lastConsumedSquadSettingsBundlerFocusNonce) return false;
  lastConsumedSquadSettingsBundlerFocusNonce = nonce;
  return true;
}

/** Test helper — reset focus consumption between cases. */
export function resetSquadSettingsBundlerFocusConsumption(): void {
  lastConsumedSquadSettingsBundlerFocusNonce = 0;
}

/**
 * Open #settings → Network → Sponsored gas when a squad can host that editor.
 * No-ops (stays on Profile) when no squad is available to select.
 */
export function focusSquadSettingsBundlerEditor() {
  const list = get(squads);
  if (list.length === 0) return;

  const preferred = get(activeSquadId) ?? get(lastOpenedSquadId);
  const squad = (preferred ? list.find((s) => s.id === preferred) : null) ?? list[0];
  if (!squad) return;

  activeTopNavTab.set('squads');
  activeSquadId.set(squad.id);
  openSquadSettingsChannel('network');
  // syncSquadsHubSelection may clear selection when the list is empty mid-flush
  if (!get(activeSquadId)) return;
  squadSettingsBundlerFocusNonce.update((n) => n + 1);
}

/** Bumped to open #settings → network editor from the Status checklist CTA. */
export const squadSettingsNetworkFocusNonce = writable(0);
export const squadSettingsNetworkFocusSlot = writable<SquadNetworkSlot>('primary');

export function focusSquadSettingsNetworkEditor(slot: SquadNetworkSlot = 'primary') {
  openSquadSettingsChannel('network');
  squadSettingsNetworkFocusSlot.set(slot);
  squadSettingsNetworkFocusNonce.update((n) => n + 1);
}

/** Bumped to open Profile → username block from Commons Early Adopter CTA. */
export const profileUsernameFocusNonce = writable(0);

/** Survives profile remount so the username view opens once per nonce bump. */
let lastConsumedProfileUsernameFocusNonce = 0;

/** Returns true once per nonce bump (safe across component remounts). */
export function consumeProfileUsernameFocus(): boolean {
  const nonce = get(profileUsernameFocusNonce);
  if (nonce <= lastConsumedProfileUsernameFocusNonce) return false;
  lastConsumedProfileUsernameFocusNonce = nonce;
  return true;
}

/** Test helper — reset focus consumption between cases. */
export function resetProfileUsernameFocusConsumption(): void {
  lastConsumedProfileUsernameFocusNonce = 0;
}

export function focusProfileUsername() {
  openAccountProfile();
  profileUsernameFocusNonce.update((n) => n + 1);
}

/** Bumped when the Rust SQLite poll replica changes for a parent (local or remote MLS ingest). */
export const dashboardPollReplicaNonceByParentId = writable<Record<string, number>>({});

/** Bumped when peer MLS allowlist announces apply — panels refetch. */
export const squadAllowlistNonceByParentId = writable<Record<string, number>>({});

/** Bumped when peer MLS tracked-token announces apply — panels refetch. */
export const squadTrackedTokensNonceByParentId = writable<Record<string, number>>({});

/** Bumped when MLS governance process hints apply — hats, crew maps, ACL, and proposals revalidate from chain. */
export const governanceProcessNonceByParentId = writable<Record<string, number>>({});

/** Invalidate on-chain gov UI snapshots for this parent (local write or MLS ingest). */
export function bumpGovernanceProcessNonce(parentId: string): void {
  const id = parentId.trim();
  if (!id) return;
  governanceProcessNonceByParentId.update((m) => ({ ...m, [id]: (m[id] ?? 0) + 1 }));
}

/** Bumped when Join inbox meta / key_rotated MLS announces apply. */
export const joinInboxMetaNonceBySquadId = writable<Record<string, number>>({});

squadGovernanceChannelMode.subscribe((mode) => {
  if (typeof localStorage === 'undefined') return;
  const key = persistenceKey(SQUAD_GOVERNANCE_MODE_PREFIX);
  if (!key) return;
  try {
    localStorage.setItem(key, mode);
  } catch {
    // ignore quota
  }
});

settingsChannelMode.subscribe((mode) => {
  if (typeof localStorage === 'undefined') return;
  const key = persistenceKey(SETTINGS_CHANNEL_MODE_PREFIX);
  if (!key) return;
  try {
    localStorage.setItem(key, mode);
  } catch {
    // ignore quota
  }
});

squadToolsChannelMode.subscribe((mode) => {
  if (typeof localStorage === 'undefined') return;
  const key = persistenceKey(TOOLS_CHANNEL_MODE_PREFIX);
  if (!key) return;
  try {
    localStorage.setItem(key, mode);
  } catch {
    // ignore quota
  }
});

export const showMembersPanel = writable<boolean>(false);

export const LAST_SQUAD_ID_PREFIX = 'pacto_last_squad_id';
export const LAST_CHANNEL_ID_PREFIX = 'pacto_last_channel_id';
export const LAST_CHANNEL_BY_SQUAD_PREFIX = 'pacto_last_channel_by_squad';
export const LAST_HUB_CHANNEL_NAME_BY_SQUAD_PREFIX = 'pacto_last_hub_channel_name_by_squad';
export const SQUAD_NAV_ORDER_PREFIX = 'pacto_squad_nav_order';

export const lastOpenedSquadId = writable<string | null>(null);
export const lastOpenedChannelId = writable<string | null>(null);
export const lastChannelBySquadId = writable<Record<string, string>>({});
export const lastHubChannelNameBySquadId = writable<Record<string, string>>({});
/** Manual Discord-style squad rail order (squad ids, top → bottom). */
export const squadNavOrder = writable<string[]>([]);

lastOpenedSquadId.subscribe((id) => {
  if (typeof localStorage === 'undefined') return;
  const key = persistenceKey(LAST_SQUAD_ID_PREFIX);
  if (!key) return;
  if (id) localStorage.setItem(key, id);
  else localStorage.removeItem(key);
});
lastOpenedChannelId.subscribe((id) => {
  if (typeof localStorage === 'undefined') return;
  const key = persistenceKey(LAST_CHANNEL_ID_PREFIX);
  if (!key) return;
  if (id) localStorage.setItem(key, id);
  else localStorage.removeItem(key);
});
lastChannelBySquadId.subscribe((map) => {
  if (typeof localStorage === 'undefined') return;
  const key = persistenceKey(LAST_CHANNEL_BY_SQUAD_PREFIX);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // ignore quota
  }
});
lastHubChannelNameBySquadId.subscribe((map) => {
  if (typeof localStorage === 'undefined') return;
  const key = persistenceKey(LAST_HUB_CHANNEL_NAME_BY_SQUAD_PREFIX);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // ignore quota
  }
});
squadNavOrder.subscribe((ids) => {
  if (typeof localStorage === 'undefined') return;
  const key = persistenceKey(SQUAD_NAV_ORDER_PREFIX);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    // ignore quota
  }
});
