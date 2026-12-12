/**
 * Accept open-channel MLS welcomes, then attach the sidebar row.
 */

import { get } from 'svelte/store';
import { listMlsGroups, listPendingMlsWelcomes } from '../api/nostr';
import { acceptStagedChannelWelcome, attachChannelToParent } from '../invites/accept-invite';
import { sameMlsGroupId } from '../invites/declined-welcomes';
import { offeredWelcomes } from '../invites/pending-welcomes';
import {
  isHubChannelRow,
  openCustomChannelTargets,
  type ChannelAccess,
} from '../parent/channel-access';
import { blockedDmNpubs } from '../../stores/dm';
import { declinedWelcomeGroupIds } from '../../stores/invite-decisions';
import { pendingSquadAdmissions } from '../../stores/pending-squad-admission';
import { pendingWelcomeFinalizations } from '../../stores/pending-welcome-finalization';
import { squads } from '../../stores/squads';
import { currentNpubForPersistence } from '../../stores/persistence-context';
import { dmError } from '../utils/dm-debug';
import {
  forgetPendingOpenChannelJoin,
  pendingOpenChannelJoins,
  pruneExpiredPendingOpenChannelJoins,
  type PendingOpenChannelJoin,
} from './pending-open-channel-joins';
import {
  isSquadStateSyncInFlight,
  requestSquadStateSync,
  squadStateSyncRequestInFlight,
} from './squad-state-sync';

export type OpenChannelJoinTarget = {
  parentId: string;
  groupId: string;
  name: string;
  access: 'open' | 'closed';
};

type PendingWelcomes = Awaited<ReturnType<typeof listPendingMlsWelcomes>>;

const completingGroupIds = new Set<string>();
const requestedRecoveryKeys = new Set<string>();
const recoveryWaiters = new Set<() => void>();

export function resetOpenChannelJoinSessionForTests(): void {
  completingGroupIds.clear();
  requestedRecoveryKeys.clear();
  for (const unsubscribe of recoveryWaiters) unsubscribe();
  recoveryWaiters.clear();
}

function wantedJoinForGroup(groupId: string): PendingOpenChannelJoin | undefined {
  return get(pendingOpenChannelJoins).find((row) => sameMlsGroupId(row.groupId, groupId));
}

function localCustomChannelTarget(groupId: string): OpenChannelJoinTarget | null {
  for (const squad of get(squads)) {
    const channel = squad.channels.find((ch) => sameMlsGroupId(ch.groupId, groupId));
    if (!channel || isHubChannelRow(channel) || channel.access === 'public') continue;
    const access: ChannelAccess = channel.access === 'closed' ? 'closed' : 'open';
    return { parentId: squad.id, groupId: channel.groupId, name: channel.name, access };
  }
  return null;
}

/** Catch up / offered-welcome: this group is a wanted or already-local custom channel. */
export function openChannelJoinTarget(groupId: string): OpenChannelJoinTarget | null {
  const id = groupId.trim();
  if (!id) return null;
  const wanted = wantedJoinForGroup(id);
  if (wanted) {
    return {
      parentId: wanted.parentId,
      groupId: wanted.groupId,
      name: wanted.name,
      access: wanted.access === 'closed' ? 'closed' : 'open',
    };
  }
  return localCustomChannelTarget(id);
}

function parentHasChannel(parentId: string, groupId: string): boolean {
  const parent = get(squads).find((s) => s.id === parentId);
  return !!parent?.channels.some((ch) => sameMlsGroupId(ch.groupId, groupId));
}

function drainTargets(groupId?: string): OpenChannelJoinTarget[] {
  const wanted: OpenChannelJoinTarget[] = get(pendingOpenChannelJoins).map((row) => ({
    parentId: row.parentId,
    groupId: row.groupId,
    name: row.name,
    access: row.access === 'closed' ? 'closed' : 'open',
  }));
  const wantedKeys = new Set(wanted.map((row) => row.groupId.trim().toLowerCase()));
  const ghosts: OpenChannelJoinTarget[] = [];
  for (const squad of get(squads)) {
    for (const channel of openCustomChannelTargets(squad.channels)) {
      const gid = channel.groupId.trim();
      if (wantedKeys.has(gid.toLowerCase())) continue;
      ghosts.push({ parentId: squad.id, groupId: gid, name: channel.name, access: 'open' });
    }
  }
  const all = [...wanted, ...ghosts];
  return groupId ? all.filter((row) => sameMlsGroupId(row.groupId, groupId)) : all;
}

async function completeOpenChannelJoin(
  target: OpenChannelJoinTarget,
  welcomes: PendingWelcomes,
  joinedGroupIds: string[],
): Promise<void> {
  if (target.access === 'closed') return;
  const key = target.groupId.trim().toLowerCase();
  if (!key || completingGroupIds.has(key)) return;
  completingGroupIds.add(key);
  try {
    const welcome = welcomes.find((row) => sameMlsGroupId(row.nostr_group_id, target.groupId));
    if (welcome) {
      await acceptStagedChannelWelcome({
        welcomeId: welcome.id,
        channelGroupId: welcome.nostr_group_id?.trim() || target.groupId,
        parentId: target.parentId,
        channelName: target.name,
        access: 'open',
      });
      forgetPendingOpenChannelJoin(target.groupId);
      return;
    }
    const alreadyJoined = joinedGroupIds.some((id) => sameMlsGroupId(id, target.groupId));
    if (!alreadyJoined) return;
    if (!parentHasChannel(target.parentId, target.groupId)) {
      attachChannelToParent(target.parentId, target.groupId, target.name, 'open');
    }
    forgetPendingOpenChannelJoin(target.groupId);
  } catch (e) {
    dmError('completeOpenChannelJoin', e);
  } finally {
    completingGroupIds.delete(key);
  }
}

async function requestChannelRecovery(
  targets: Array<{ parentId: string; groupId: string }>,
  reason: 'catalog' | 'membership',
  alreadyRequestedParents?: Set<string>,
): Promise<Set<string>> {
  const account = get(currentNpubForPersistence);
  if (!account) return new Set();
  const parents = new Map<string, string[]>();
  for (const target of targets) {
    const key = `${account}:${reason}:${target.parentId.toLowerCase()}:${target.groupId.toLowerCase()}`;
    if (requestedRecoveryKeys.has(key)) continue;
    requestedRecoveryKeys.add(key);
    const keys = parents.get(target.parentId);
    if (keys) keys.push(key);
    else parents.set(target.parentId, [key]);
  }
  const sentParents = new Set<string>();
  await Promise.all(
    [...parents].map(async ([parentId, keys]) => {
      if (alreadyRequestedParents?.has(parentId)) {
        // Drop catalog keys so a later unmatched Welcome can rediscover.
        for (const key of keys) requestedRecoveryKeys.delete(key);
        return;
      }
      let keepKeys = false;
      try {
        if (await requestSquadStateSync(parentId)) {
          sentParents.add(parentId);
          keepKeys = true;
          return;
        }
        if (!isSquadStateSyncInFlight(parentId)) return;
        let unsubscribe: () => void = () => undefined;
        unsubscribe = squadStateSyncRequestInFlight.subscribe(() => {
          if (isSquadStateSyncInFlight(parentId)) return;
          unsubscribe();
          recoveryWaiters.delete(unsubscribe);
          for (const key of keys) requestedRecoveryKeys.delete(key);
          if (get(currentNpubForPersistence) === account) void tryCompleteOpenChannelJoins();
        });
        recoveryWaiters.add(unsubscribe);
        keepKeys = true;
      } catch (e) {
        dmError('requestSquadStateSync for channel recovery', e);
      } finally {
        if (!keepKeys) {
          for (const key of keys) requestedRecoveryKeys.delete(key);
        }
      }
    }),
  );
  return sentParents;
}

/** Unknown Welcomes prompt catalog discovery, never an inferred squad association. */
async function requestCatalogForUnmatchedWelcomes(
  welcomes: PendingWelcomes,
  alreadyRequestedParents: Set<string>,
): Promise<void> {
  const parents = get(squads);
  if (parents.length === 0) return;
  const unmatched = offeredWelcomes({
    welcomes,
    squadIds: parents.map((s) => s.id),
    channelGroupIds: [
      ...parents.flatMap((s) => s.channels.map((ch) => ch.groupId)),
      ...get(pendingOpenChannelJoins).map((row) => row.groupId),
      ...get(pendingWelcomeFinalizations).map((row) => row.groupId),
    ],
    declinedGroupIds: get(declinedWelcomeGroupIds),
    pendingAdmissionGroupIds: get(pendingSquadAdmissions).map((p) => p.groupId),
    blockedNpubs: get(blockedDmNpubs),
    unmaterialized: [],
  });
  await requestChannelRecovery(
    parents.flatMap((parent) =>
      unmatched.map((welcome) => ({ parentId: parent.id, groupId: welcome.groupId })),
    ),
    'catalog',
    alreadyRequestedParents,
  );
}

export async function tryCompleteOpenChannelJoins(groupId?: string | null): Promise<void> {
  pruneExpiredPendingOpenChannelJoins();
  const filter = groupId?.trim() || undefined;
  const targets = drainTargets(filter);
  if (targets.length === 0 && get(squads).length === 0) return;
  let welcomes: PendingWelcomes;
  try {
    welcomes = await listPendingMlsWelcomes();
  } catch (e) {
    dmError('listPendingMlsWelcomes for open-channel join', e);
    return;
  }
  let joinedGroupIds: string[] = [];
  let membershipKnown = true;
  if (targets.length > 0) {
    try {
      joinedGroupIds = await listMlsGroups();
    } catch (e) {
      dmError('listMlsGroups for open-channel join', e);
      membershipKnown = false;
    }
  }
  for (const target of targets) {
    await completeOpenChannelJoin(target, welcomes, joinedGroupIds);
  }
  const missingTargets = membershipKnown
    ? targets.filter(
        (target) =>
          target.access === 'open' &&
          !welcomes.some((row) => sameMlsGroupId(row.nostr_group_id, target.groupId)) &&
          !joinedGroupIds.some((id) => sameMlsGroupId(id, target.groupId)),
      )
    : [];
  const requestedParents = await requestChannelRecovery(missingTargets, 'membership');
  await requestCatalogForUnmatchedWelcomes(
    welcomes.filter(
      (row) =>
        (!filter || sameMlsGroupId(row.nostr_group_id, filter)) &&
        !targets.some((target) => sameMlsGroupId(row.nostr_group_id, target.groupId)),
    ),
    requestedParents,
  );
}
