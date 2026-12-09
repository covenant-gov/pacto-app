import { get } from 'svelte/store';
import { lockAppSession } from '../app/lock-app-session';
import { openSquadChannel, activateSquadHub } from '../squad-hub-nav';
import { selectTopNavSpace } from '../shell/select-top-nav-space';
import { closeCatchUpDrawer, catchUpDrawerOpen } from '../../stores/catch-up';
import {
  activeDmId,
  activeDmTab,
  activeSquadId,
  activeTopNavTab,
  activeView,
  activeChannelId,
  allDmEntriesUnified,
  composingNewChat,
  dmList,
  pendingList,
  pinnedList,
  requestsList,
  type DmTab,
} from '../../stores/app';
import { openAccountProfile, openAccountSettings, openAccountWallet } from '../../stores/navigation';
import { requestNewSquad } from '../../stores/squad-recreate';
import { requestedSettingsSection, openSecurityBackupSection } from '../../stores/sensitive-export';
import { squads } from '../../stores/squads';
import type { PaletteCommand } from './items';

function dmEntries(tab: DmTab) {
  if (tab === 'friends') return get(dmList);
  if (tab === 'requests') return get(requestsList);
  if (tab === 'pending') return get(pendingList);
  if (tab === 'pinned') return get(pinnedList);
  return get(allDmEntriesUnified);
}

function openDm(npub: string) {
  selectTopNavSpace('dms');
  const lists: DmTab[] = ['pinned', 'friends', 'requests', 'pending'];
  const tab = lists.find((candidate) => dmEntries(candidate).some((entry) => entry.npub === npub));
  if (tab) activeDmTab.set(tab);
  composingNewChat.set(false);
  activeDmId.set(npub);
}

/** Previous or next row in the open DM list, or the open squad's channels. */
export function moveConversation(direction: -1 | 1): void {
  const space = get(activeTopNavTab);
  if (space === 'dms') {
    const entries = dmEntries(get(activeDmTab));
    if (entries.length === 0) return;
    const current = entries.findIndex((entry) => entry.npub === get(activeDmId));
    const next =
      current < 0
        ? direction > 0
          ? 0
          : entries.length - 1
        : Math.min(entries.length - 1, Math.max(0, current + direction));
    openDm(entries[next]!.npub);
    return;
  }
  if (space !== 'squads') return;
  const squadId = get(activeSquadId);
  const squad = get(squads).find((item) => item.id === squadId);
  if (!squad || squad.channels.length === 0) return;
  const channels = [...squad.channels].sort((a, b) => a.order - b.order);
  const current = channels.findIndex((channel) => channel.groupId === get(activeChannelId));
  const next =
    current < 0
      ? direction > 0
        ? 0
        : channels.length - 1
      : Math.min(channels.length - 1, Math.max(0, current + direction));
  const channel = channels[next];
  if (!channel) return;
  openSquadChannel(squad.id, channel);
}

function openCatchUpChat(chatId: string) {
  const dmHit = ['pinned', 'friends', 'requests', 'pending'].some((tab) =>
    dmEntries(tab as DmTab).some((entry) => entry.npub === chatId),
  );
  if (dmHit || chatId.startsWith('npub')) {
    openDm(chatId);
    return;
  }
  const squad = get(squads).find(
    (item) => item.id === chatId || item.channels.some((channel) => channel.groupId === chatId),
  );
  const channel = squad?.channels.find((item) => item.groupId === chatId);
  if (squad && channel) {
    openSquadChannel(squad.id, channel);
    return;
  }
  activeView.set('hub');
  catchUpDrawerOpen.set(true);
}

export function runPaletteCommand(command: PaletteCommand): void {
  if (command.type !== 'catch-up') closeCatchUpDrawer();
  switch (command.type) {
    case 'dm':
      openDm(command.npub);
      break;
    case 'squad':
      activateSquadHub(command.squadId);
      break;
    case 'channel':
      openSquadChannel(command.squadId, { groupId: command.groupId, name: command.name });
      break;
    case 'profile':
      openAccountProfile();
      break;
    case 'wallet':
      openAccountWallet();
      break;
    case 'settings':
      openAccountSettings();
      break;
    case 'security':
      openSecurityBackupSection();
      break;
    case 'appearance':
      requestedSettingsSection.set('settings-app');
      openAccountSettings();
      break;
    case 'new-message':
      selectTopNavSpace('dms');
      composingNewChat.set(true);
      activeDmTab.set('pending');
      activeDmId.set(null);
      break;
    case 'new-squad':
      selectTopNavSpace('squads');
      requestNewSquad();
      break;
    case 'requests':
      selectTopNavSpace('dms');
      composingNewChat.set(false);
      activeDmTab.set('requests');
      break;
    case 'pending':
      selectTopNavSpace('dms');
      composingNewChat.set(false);
      activeDmTab.set('pending');
      break;
    case 'catch-up':
      activeView.set('hub');
      catchUpDrawerOpen.set(true);
      break;
    case 'catch-up-entry':
      openCatchUpChat(command.chatId);
      break;
    default:
      break;
  }
}

export function lockFromShortcut(): void {
  void lockAppSession();
}
