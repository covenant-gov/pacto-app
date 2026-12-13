import { hydrateWalletSummaryCacheFromDisk } from '../lib/wallet/wallet-summary-cache';
import { hydrateTreasurySafesCacheFromDisk } from '../lib/dashboard/treasury-safes-cache';
import { hydrateSquadInfraCacheFromDisk } from '../lib/dashboard/squad-infra-cache';
import { hydrateSquadMemberEvmCacheFromDisk } from '../lib/dashboard/squad-member-evm-cache';
import { hydrateGovernanceSnapshotCacheFromDisk } from '../lib/dashboard/governance-snapshot-cache';
import { hydrateSettingsChainCacheFromDisk } from '../lib/dashboard/settings-chain-cache';
import { hydrateSafeStateCacheFromDisk } from '../lib/dashboard/safe-state-disk-cache';
import { hydrateMutinyProcessTxFromDisk } from '../lib/governance/mutiny-process-tx';
import { safeStateByTreasuryId } from './safe';
import { loadDeferredSquadRosterKeyParentIds } from '../lib/squad/squad-roster-key-choice';
import { getInviteDecisionLoadEntries } from './invite-decisions';
import { setCurrentNpubForPersistence, persistenceKey } from './persistence-context';
import './commons-my-region';
import { loadPendingSquadAdmissions } from './pending-squad-admission';
import { loadPendingWelcomeFinalizations } from './pending-welcome-finalization';
import {
  loadPendingAdmitQueue,
  startPendingAdmitDrain,
} from '../lib/parent/pending-admit';
import {
  reconcileStaleInviteDecisions,
  tryCompleteAllPendingSquadAdmissions,
} from '../lib/invites/accept-invite';
import { tryCompleteAllPendingWelcomeFinalizations } from '../lib/invites/pending-welcomes';
import {
  startJoinInboxHolderSync,
} from '../lib/squad/join-inbox-holder-sync';
import {
  loadPendingApprovedJoins,
  tryCompletePendingApprovedJoins,
} from '../lib/squad/join-request-finalize';
import { loadPendingOpenChannelJoins } from '../lib/squad/pending-open-channel-joins';
import { tryCompleteOpenChannelJoins } from '../lib/squad/open-channel-join';
import { loadBackupVerified } from './backup-verification';
import { loadTorRoutingEnabled } from './tor';
import {
  SQUAD_GOVERNANCE_MODE_PREFIX,
  parseSquadGovernanceChannelMode,
  squadGovernanceChannelMode,
  SETTINGS_CHANNEL_MODE_PREFIX,
  parseSettingsChannelMode,
  settingsChannelMode,
  TOOLS_CHANNEL_MODE_PREFIX,
  parseSquadToolsChannelMode,
  squadToolsChannelMode,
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
} from './navigation';
import { parseSquadNavOrder } from '../lib/squad/squad-nav-order';
import {
  activeDmId,
  pinnedDmNpubs,
  PINNED_DM_NPUBS_PREFIX,
  parseStoredDmPins,
  trimPinnedDmNpubsToEligible,
  LAST_DM_NPUB_PREFIX,
  newChatDraftNpub,
  newChatDraftMessage,
  NEW_CHAT_DRAFT_NPUB_PREFIX,
  NEW_CHAT_DRAFT_MESSAGE_PREFIX,
  dmMessagePolicy,
  parseDmMessagePolicy,
} from './dm';
import { hydrateSquadsFromDb } from '../lib/squad/squad-catalog';
import { migrateLastHubChannelNamesBySquad } from '../lib/squad/hub-channel-names';
import { hydrateLocale } from './locale';
import { loadStartupCheckPreference } from './startup-check';
import { loadSendTypingIndicatorsPreference } from './typing-indicators';
import { loadStripTrackingMarkersPreference } from './strip-tracking-markers';
import { loadWebPreviewsPreference } from './web-previews';
import { getDmMessagePolicy } from '../lib/api/nostr';
import { loadDmSidebarSections } from '../lib/dm/dm-sidebar-sections';
import { loadFeatureFlagOverrides } from './feature-flags';
import { loadBiometricUnlockPreference } from './biometric-unlock';
import { loadMlsHistoryWelcome } from './mls-history-welcome';
import { loadWalletPeerInfoMutes } from './wallet-peer-info-mute';
import { loadLastSeenPollCreatedAt } from './polls-hub-alerts';
import { loadLastSeenEventCardAt } from './events-hub-alerts';
import { loadLastSeenDocCardAt } from './docs-hub-alerts';

export {
  currentNpubForPersistence,
  setCurrentNpubForPersistence,
  persistenceKey,
} from './persistence-context';

/** Load account-specific state from localStorage for the given npub. Call after login/create/import/unlock. */
export function loadAccountState(npub: string): void {
  setCurrentNpubForPersistence(npub);
  void loadBackupVerified();
  void loadTorRoutingEnabled();
  loadMlsHistoryWelcome(npub);
  loadWalletPeerInfoMutes(npub);
  loadPendingSquadAdmissions(npub);
  loadPendingWelcomeFinalizations(npub);
  loadPendingAdmitQueue();
  loadPendingApprovedJoins();
  loadPendingOpenChannelJoins();
  startPendingAdmitDrain();
  startJoinInboxHolderSync();
  void tryCompleteAllPendingSquadAdmissions();
  void tryCompleteAllPendingWelcomeFinalizations();
  void tryCompletePendingApprovedJoins();
  // Nav order must load before hydrate reconciles / seeds the rail.
  if (typeof localStorage !== 'undefined') {
    try {
      const navKey = persistenceKey(SQUAD_NAV_ORDER_PREFIX);
      if (navKey) {
        squadNavOrder.set(parseSquadNavOrder(localStorage.getItem(navKey)));
      } else {
        squadNavOrder.set([]);
      }
    } catch {
      squadNavOrder.set([]);
    }
  }
  void hydrateSquadsFromDb()
    .then(() => {
      reconcileStaleInviteDecisions();
    })
    .catch((e) => {
      console.warn('[persistence] squad DB hydrate failed', e);
    })
    .finally(() => {
      void tryCompleteOpenChannelJoins();
    });
  if (typeof localStorage === 'undefined') return;
  try {
    const pinnedKey = `${PINNED_DM_NPUBS_PREFIX}_${npub}`;
    const rawPinned = localStorage.getItem(pinnedKey);
    if (rawPinned) {
      pinnedDmNpubs.set(new Set(parseStoredDmPins(rawPinned)));
      trimPinnedDmNpubsToEligible({ publish: false });
    }
    const lastDm = localStorage.getItem(`${LAST_DM_NPUB_PREFIX}_${npub}`)?.trim();
    if (lastDm) activeDmId.set(lastDm);
    const draftNpub = localStorage.getItem(`${NEW_CHAT_DRAFT_NPUB_PREFIX}_${npub}`);
    newChatDraftNpub.set(draftNpub ?? '');
    const draftMessage = localStorage.getItem(`${NEW_CHAT_DRAFT_MESSAGE_PREFIX}_${npub}`);
    newChatDraftMessage.set(draftMessage ?? '');
    const lastSquad = localStorage.getItem(`${LAST_SQUAD_ID_PREFIX}_${npub}`);
    if (lastSquad) lastOpenedSquadId.set(lastSquad);
    const lastChannel = localStorage.getItem(`${LAST_CHANNEL_ID_PREFIX}_${npub}`);
    if (lastChannel) lastOpenedChannelId.set(lastChannel);
    const rawBySquad = localStorage.getItem(`${LAST_CHANNEL_BY_SQUAD_PREFIX}_${npub}`);
    if (rawBySquad) {
      try {
        const parsed = JSON.parse(rawBySquad) as unknown;
        lastChannelBySquadId.set(typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, string>) : {});
      } catch {
        lastChannelBySquadId.set({});
      }
    }
    let toolsModeFromLegacyShelf: 'polls' | 'events' | 'docs' | null = null;
    const rawHubBySquad = localStorage.getItem(`${LAST_HUB_CHANNEL_NAME_BY_SQUAD_PREFIX}_${npub}`);
    if (rawHubBySquad) {
      try {
        const parsed = JSON.parse(rawHubBySquad) as unknown;
        if (typeof parsed === 'object' && parsed !== null) {
          const { hubs, toolsModeFromLegacy } = migrateLastHubChannelNamesBySquad(
            parsed as Record<string, string>,
            lastSquad,
          );
          toolsModeFromLegacyShelf = toolsModeFromLegacy;
          lastHubChannelNameBySquadId.set(hubs);
        } else {
          lastHubChannelNameBySquadId.set({});
        }
      } catch {
        lastHubChannelNameBySquadId.set({});
      }
    }

    for (const [key, setStore] of getInviteDecisionLoadEntries(npub)) {
      try {
        const raw = localStorage.getItem(key);
        const arr = raw ? (JSON.parse(raw) as unknown) : [];
        setStore(Array.isArray(arr) ? (arr as string[]).filter((x) => typeof x === 'string') : []);
      } catch {
        setStore([]);
      }
    }
    // reconcileStaleInviteDecisions already runs after hydrateSquadsFromDb() completes
    const rawSquadGovernanceMode = localStorage.getItem(`${SQUAD_GOVERNANCE_MODE_PREFIX}_${npub}`);
    squadGovernanceChannelMode.set(parseSquadGovernanceChannelMode(rawSquadGovernanceMode));
    const rawSettingsChannelMode = localStorage.getItem(`${SETTINGS_CHANNEL_MODE_PREFIX}_${npub}`);
    settingsChannelMode.set(parseSettingsChannelMode(rawSettingsChannelMode));
    const rawBoardChannelMode = localStorage.getItem(`${TOOLS_CHANNEL_MODE_PREFIX}_${npub}`);
    if (rawBoardChannelMode != null && rawBoardChannelMode.trim() !== '') {
      squadToolsChannelMode.set(parseSquadToolsChannelMode(rawBoardChannelMode));
    } else if (toolsModeFromLegacyShelf) {
      squadToolsChannelMode.set(toolsModeFromLegacyShelf);
    } else {
      squadToolsChannelMode.set(parseSquadToolsChannelMode(rawBoardChannelMode));
    }
  } catch {
    // ignore parse errors
  }
  // Each of these self-guards its own storage access; kept outside the block above so an
  // unrelated parse failure earlier in that try doesn't silently skip loading them.
  loadStartupCheckPreference(npub);
  loadDmSidebarSections();
  loadSendTypingIndicatorsPreference(npub);
  loadStripTrackingMarkersPreference(npub);
  loadWebPreviewsPreference(npub);
  void getDmMessagePolicy()
    .then((policy) => dmMessagePolicy.set(parseDmMessagePolicy(policy)))
    .catch(() => {
      dmMessagePolicy.set('everyone');
    });
  loadFeatureFlagOverrides(npub);
  loadBiometricUnlockPreference(npub);
  loadLastSeenPollCreatedAt(npub);
  loadLastSeenEventCardAt(npub);
  loadLastSeenDocCardAt(npub);
  loadDeferredSquadRosterKeyParentIds();
  hydrateWalletSummaryCacheFromDisk(npub);
  hydrateTreasurySafesCacheFromDisk(npub);
  hydrateSquadInfraCacheFromDisk(npub);
  hydrateSquadMemberEvmCacheFromDisk(npub);
  hydrateGovernanceSnapshotCacheFromDisk(npub);
  hydrateSettingsChainCacheFromDisk(npub);
  hydrateMutinyProcessTxFromDisk();
  hydrateSafeStateCacheFromDisk(npub, (rows) => {
    safeStateByTreasuryId.update((cur) => ({ ...cur, ...rows }));
  });
  hydrateLocale(npub);
}
