/**
 * Squad / squad-pair hub navigation (Squads top tab).
 * See ai-docs/networks/RNF_PLAN.md.
 */
import { get } from 'svelte/store';
import {
  activeSquadId,
  activeChannelId,
  activeHubChannelName,
  activeView,
  activeTopNavTab,
  lastChannelBySquadId,
  lastHubChannelNameBySquadId,
  lastOpenedChannelId,
  lastOpenedSquadId,
} from '../stores/navigation';
import {
  squads,
  squadInfraByParentId,
  SETTINGS_CHANNEL_ID,
  SQUAD_GOVERNANCE_CHANNEL_ID,
  SQUAD_WARGAME_CHANNEL_ID,
  isVirtualHubChannelId,
  type Squad,
} from '../stores/squads';
import {
  toolsModeFromObsoleteHubName,
  normalizeHubChannelName,
  remapObsoleteHubChannelId,
  defaultGovernanceStackChannelId,
  isSquadGovernanceChromeChannelId,
  SQUAD_GOVERNANCE_CHANNEL_NAME,
} from './squad/hub-channel-names';
import { resolveHubChannelNameForGroupSelection } from './mls/virtual-channel-bucket';
import { pactoGovInfraRow } from './governance/api';
import { squadToolsChannelMode } from '../stores/navigation';

const VIRTUAL_HUB_CHANNEL_IDS = new Set([
  SQUAD_GOVERNANCE_CHANNEL_ID,
  SQUAD_WARGAME_CHANNEL_ID,
  SETTINGS_CHANNEL_ID,
]);

function hasLivePactoGov(parentId: string): boolean {
  const map = get(squadInfraByParentId);
  if (!Object.prototype.hasOwnProperty.call(map, parentId)) return false;
  return pactoGovInfraRow(map[parentId]) != null;
}

export function resolveHubParentSquad(allSquads: Squad[], squadId: string | null): Squad | undefined {
  if (!squadId) return undefined;
  return allSquads.find((s) => s.id === squadId);
}

/** Parent open in the hub (dashboard / channels) from `activeSquadId`. */
export function resolveOpenHubParent(allSquads: Squad[], squadId: string | null): Squad | null {
  if (!squadId) return null;
  return allSquads.find((s) => s.id === squadId) ?? null;
}

/** Parent squad id for an MLS channel group (announcements row or child channel). */
export function parentIdForChannelGroup(allSquads: Squad[], groupId: string): string | null {
  const gid = groupId.trim();
  if (!gid) return null;
  for (const s of allSquads) {
    if (s.id === gid) return s.id;
    if (s.channels.some((ch) => ch.groupId === gid)) return s.id;
  }
  return null;
}

export function resolveHubChannelForSquad(
  squad: Squad,
  lastChannelBySquad: Record<string, string>,
  lastHubChannelNameBySquad: Record<string, string>
): { channelId: string | null; hubChannelName: string | null } {
  const sorted = [...squad.channels].sort((a, b) => a.order - b.order);
  const firstCh = sorted[0];
  const lastForSquad = remapObsoleteHubChannelId(lastChannelBySquad[squad.id]) ?? undefined;
  const lastValid =
    !!lastForSquad &&
    (sorted.some((c) => c.groupId === lastForSquad) || VIRTUAL_HUB_CHANNEL_IDS.has(lastForSquad));

  let channelId: string | null;
  if (lastValid && lastForSquad && isVirtualHubChannelId(lastForSquad)) {
    channelId = lastForSquad;
  } else if (lastValid) {
    channelId =
      sorted.find((c) => c.groupId === lastForSquad)?.groupId ?? firstCh?.groupId ?? null;
  } else {
    channelId = defaultGovernanceStackChannelId(hasLivePactoGov(squad.id));
  }

  const lastHubRaw = lastHubChannelNameBySquad[squad.id] ?? null;
  const boardMode = toolsModeFromObsoleteHubName(lastHubRaw);
  if (boardMode) squadToolsChannelMode.set(boardMode);

  const hubChannelName =
    channelId && !VIRTUAL_HUB_CHANNEL_IDS.has(channelId)
      ? resolveHubChannelNameForGroupSelection(
          sorted,
          channelId,
          normalizeHubChannelName(lastHubRaw) ?? lastHubRaw,
        )
      : null;

  return { channelId, hubChannelName };
}

function isActiveChannelValidForSquad(squad: Squad, channelId: string | null): boolean {
  const id = remapObsoleteHubChannelId(channelId) ?? null;
  if (!id || id.startsWith('creating-')) return false;
  if (VIRTUAL_HUB_CHANNEL_IDS.has(id)) return true;
  return squad.channels.some((c) => c.groupId === id);
}

/** Channel id to open when the sidebar `#governance` row is clicked. */
export function governanceChannelIdForSidebarClick(
  squadId: string,
  lastChannelBySquad: Record<string, string>,
): string {
  const last = remapObsoleteHubChannelId(lastChannelBySquad[squadId]) ?? null;
  if (last && isSquadGovernanceChromeChannelId(last)) return last;
  return defaultGovernanceStackChannelId(hasLivePactoGov(squadId));
}

/** Resolved channel for the open squad — used for hub routing before store sync catches up. */
export function resolveEffectiveHubChannel(
  squad: Squad | null | undefined,
  activeChannelId: string | null,
  lastChannelBySquad: Record<string, string>,
  lastHubChannelNameBySquad: Record<string, string>,
): { channelId: string | null; hubChannelName: string | null } {
  if (!squad) return { channelId: activeChannelId, hubChannelName: null };
  const remappedActive = remapObsoleteHubChannelId(activeChannelId) ?? null;
  if (isActiveChannelValidForSquad(squad, remappedActive)) {
    const hub =
      remappedActive && !VIRTUAL_HUB_CHANNEL_IDS.has(remappedActive)
        ? resolveHubChannelNameForGroupSelection(
            squad.channels,
            remappedActive,
            lastHubChannelNameBySquad[squad.id] ?? null,
          )
        : null;
    return { channelId: remappedActive, hubChannelName: hub };
  }
  const resolved = resolveHubChannelForSquad(squad, lastChannelBySquad, lastHubChannelNameBySquad);
  if (!resolved.channelId) {
    return {
      channelId: defaultGovernanceStackChannelId(hasLivePactoGov(squad.id)),
      hubChannelName: null,
    };
  }
  return resolved;
}

function applyHubChannelSelection(squad: Squad): void {
  const { channelId, hubChannelName } = resolveHubChannelForSquad(
    squad,
    get(lastChannelBySquadId),
    get(lastHubChannelNameBySquadId)
  );
  activeChannelId.set(channelId);
  activeHubChannelName.set(hubChannelName);
}

/**
 * Ensure Squads hub has a valid `(activeSquadId, activeChannelId)` pair after hydrate or tab restore.
 * Re-applies channel selection when the squad is set but the channel is missing or stale.
 */
export function syncSquadsHubSelection(): void {
  if (get(activeTopNavTab) !== 'squads') return;
  const list = get(squads);

  if (list.length === 0) {
    if (get(activeSquadId)) {
      activeSquadId.set(null);
      activeChannelId.set(null);
      activeHubChannelName.set(null);
    }
    return;
  }

  const existingId = get(activeSquadId);
  if (existingId) {
    const squad = list.find((s) => s.id === existingId);
    if (squad) {
      if (isActiveChannelValidForSquad(squad, get(activeChannelId))) return;
      applyHubChannelSelection(squad);
      return;
    }
  }

  const lastSquadId = get(lastOpenedSquadId);
  const squad = (lastSquadId ? list.find((s) => s.id === lastSquadId) : null) ?? list[0];
  if (!squad) return;

  activeSquadId.set(squad.id);
  lastOpenedSquadId.set(squad.id);
  activeView.set('hub');
  applyHubChannelSelection(squad);
}

/** Pick last-opened squad (or first) when Squads tab has rows but no active parent. */
export function restoreSquadsHubSelection(): void {
  syncSquadsHubSelection();
}

/** Open one channel in a squad, including the governance stack row. */
export function openSquadChannel(squadId: string, channel: { groupId: string; name: string }): void {
  activeTopNavTab.set('squads');
  const squad = get(squads).find((s) => s.id === squadId);
  if (!squad) return;

  const groupId =
    channel.name === SQUAD_GOVERNANCE_CHANNEL_NAME
      ? governanceChannelIdForSidebarClick(squadId, get(lastChannelBySquadId))
      : channel.groupId;
  const virtual = isVirtualHubChannelId(groupId);

  activeSquadId.set(squadId);
  lastOpenedSquadId.set(squadId);
  lastOpenedChannelId.set(groupId);
  activeChannelId.set(groupId);
  activeHubChannelName.set(virtual ? null : channel.name);
  activeView.set('hub');
  lastChannelBySquadId.update((m) => ({ ...m, [squadId]: groupId }));
  lastHubChannelNameBySquadId.update((m) => {
    const next = { ...m };
    if (virtual) delete next[squadId];
    else next[squadId] = channel.name;
    return next;
  });
}

/** Open any squad or squad-pair in the standard Squads hub. */
export function activateSquadHub(squadId: string): void {
  activeTopNavTab.set('squads');
  const squad = get(squads).find((s) => s.id === squadId);
  if (!squad) return;

  activeSquadId.set(squadId);
  lastOpenedSquadId.set(squadId);
  activeView.set('hub');
  applyHubChannelSelection(squad);
}
