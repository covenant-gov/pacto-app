/**
 * Late-joiner catch-up: sync request on #announcements; peers silently republish
 * roster EVM, known governance announces, squad network/RPC selection, open channels, and tools.
 */

import { get, writable } from 'svelte/store';
import {
  formatChannelInSquadMessage,
  getMlsGroupMembers,
  inviteMemberToGroup,
  listMlsGroups,
  listPendingMlsWelcomes,
  regenerateDeviceKeypackage,
  republishSquadTools,
  sendDmMessage,
  syncMlsGroupsNow,
} from '../api/nostr';
import {
  ANNOUNCE_TYPE_GOVERNANCE_PROCESS_UPDATED,
  ANNOUNCE_TYPE_GOVERNANCE_UPDATED,
  ANNOUNCE_TYPE_WAR_GAME_UPDATED,
  buildAnnounceContent,
  isAnnouncementsGovernanceProvider,
  type GovernanceProcessKind,
  type GovernanceProcessStack,
} from '../announcements';
import { listSquadGovReplica, parseGovReplicaSnapshot } from '../governance/gov-replica';
import {
  listSquadInfra,
  squadInfraLegacyProvider,
} from '../governance/api';
import {
  buildWarGameUpdatedPayload,
  warGameActionFromProviderPayload,
} from '../governance/war-game-announce';
import { sameMlsGroupId } from '../invites/declined-welcomes';
import { decideSquadPrivilege, requireMySquadPrivilege } from '../governance/squad-privilege-enforce';
import { currentUser } from '../../stores/auth-session';
import { publishSquadEvmRosterSnapshot } from './squad-evm-roster-snapshot';
import { publishSquadNetworkUpdated } from './squad-network-share';
import { publishSquadRpcUpdated } from './squad-rpc-share';
import { publishSquadChannelsCatalog } from './squad-channels-catalog';
import { publishSquadIdentityUpdated } from './squad-identity-announce';
import { openCustomChannelTargets } from '../parent/channel-access';
import { getAnnouncementsChannel } from '../parent-navbar';
import { dmWarn } from '../utils/dm-debug';
import { squads } from '../../stores/squads';
import { formatJoinInboxMeta, getJoinInboxState } from './join-inbox';
import { pendingOpenChannelJoins } from './pending-open-channel-joins';

export const SQUAD_STATE_SYNC_REQUEST_TYPE = 'squad_state_sync_request';
export const SQUAD_STATE_SYNC_REQUEST_VERSION = 1;

/** Announcements group ids with a sync request currently publishing. */
export const squadStateSyncRequestInFlight = writable<Set<string>>(new Set());
export const squadStateSyncRequestInFlightRevision = writable(0);

export function resetSquadStateSyncRequestInFlight(): void {
  squadStateSyncRequestInFlight.set(new Set());
  squadStateSyncRequestInFlightRevision.set(0);
  respondedRequestKeys.clear();
  lastRespondAtByParent.clear();
  channelAdmitKeys.clear();
  channelAdmitInFlight.clear();
}

export function isSquadStateSyncInFlight(announcementsGroupId: string): boolean {
  const id = announcementsGroupId.trim();
  return id.length > 0 && get(squadStateSyncRequestInFlight).has(id);
}

function markSquadStateSyncInFlight(announcementsGroupId: string): void {
  const id = announcementsGroupId.trim();
  if (!id) return;
  squadStateSyncRequestInFlight.update((s) => {
    if (s.has(id)) return s;
    const next = new Set(s);
    next.add(id);
    return next;
  });
  squadStateSyncRequestInFlightRevision.update((n) => n + 1);
}

function clearSquadStateSyncInFlight(announcementsGroupId: string): void {
  const id = announcementsGroupId.trim();
  if (!id) return;
  let removed = false;
  squadStateSyncRequestInFlight.update((s) => {
    if (!s.has(id)) return s;
    removed = true;
    const next = new Set(s);
    next.delete(id);
    return next;
  });
  if (removed) squadStateSyncRequestInFlightRevision.update((n) => n + 1);
}

const RESPOND_COOLDOWN_MS = 15_000;
const RESPONDED_KEYS_CAP = 200;
/** Insertion-ordered keys for prune (Set iteration is insertion order). */
const respondedRequestKeys = new Set<string>();
const lastRespondAtByParent = new Map<string, number>();
/** Single-responder admit dedupe: request_id + channel + requester */
const channelAdmitKeys = new Set<string>();
const channelAdmitInFlight = new Set<string>();
const CHANNEL_ADMIT_CAP = 400;

export type SquadStateSyncRequestPayload = {
  parent_id: string;
  request_id: string;
  requester_npub: string;
  requested?: string[];
  missing_group_ids?: string[];
};

export function formatSquadStateSyncRequest(params: {
  parentId: string;
  requestId: string;
  requesterNpub: string;
  missingGroupIds?: string[];
}): string {
  return JSON.stringify({
    version: SQUAD_STATE_SYNC_REQUEST_VERSION,
    type: SQUAD_STATE_SYNC_REQUEST_TYPE,
    payload: {
      parent_id: params.parentId.trim(),
      request_id: params.requestId.trim(),
      requester_npub: params.requesterNpub.trim(),
      requested: ['evm', 'infra', 'network', 'rpc', 'channels', 'identity', 'gov_replica', 'join_inbox', 'tools'],
      ...(params.missingGroupIds ? { missing_group_ids: params.missingGroupIds } : {}),
    } satisfies SquadStateSyncRequestPayload,
    pacto_virtual_bucket: 'announcements',
  });
}

export function parseSquadStateSyncRequest(
  content: string | null | undefined,
): SquadStateSyncRequestPayload | null {
  if (!content || typeof content !== 'string') return null;
  const trimmed = content.trim();
  if (!trimmed.startsWith('{')) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const root = parsed as Record<string, unknown>;
  if (root.type !== SQUAD_STATE_SYNC_REQUEST_TYPE) return null;
  const payload = root.payload;
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as Record<string, unknown>;
  const parent_id = typeof p.parent_id === 'string' ? p.parent_id.trim() : '';
  const request_id = typeof p.request_id === 'string' ? p.request_id.trim() : '';
  const requester_npub = typeof p.requester_npub === 'string' ? p.requester_npub.trim() : '';
  if (!parent_id || !request_id || !requester_npub) return null;
  const requested = Array.isArray(p.requested)
    ? p.requested.filter((x): x is string => typeof x === 'string')
    : undefined;
  let missing_group_ids: string[] | undefined;
  if (p.missing_group_ids !== undefined) {
    if (
      !Array.isArray(p.missing_group_ids) ||
      !p.missing_group_ids.every((id) => typeof id === 'string' && id.trim())
    ) return null;
    missing_group_ids = [...new Set(p.missing_group_ids.map((id: string) => id.trim()))];
  }
  return {
    parent_id,
    request_id,
    requester_npub,
    requested,
    ...(missing_group_ids ? { missing_group_ids } : {}),
  };
}

/** Test helper: clear in-memory debounce state. */
export function resetSquadStateSyncRespondStateForTests(): void {
  respondedRequestKeys.clear();
  lastRespondAtByParent.clear();
  channelAdmitKeys.clear();
  channelAdmitInFlight.clear();
}

function pruneChannelAdmitKeys(): void {
  while (channelAdmitKeys.size > CHANNEL_ADMIT_CAP) {
    const oldest = channelAdmitKeys.values().next().value;
    if (oldest === undefined) break;
    channelAdmitKeys.delete(oldest);
  }
}

function autoRequestStorageKey(npub: string, announcementsGroupId: string): string {
  return `pacto_squad_state_sync_auto_v1_${npub.trim()}_${announcementsGroupId.trim()}`;
}

function pruneRespondedRequestKeys(): void {
  while (respondedRequestKeys.size > RESPONDED_KEYS_CAP) {
    const oldest = respondedRequestKeys.values().next().value;
    if (oldest === undefined) break;
    respondedRequestKeys.delete(oldest);
  }
}

function markResponded(respondKey: string, parentId: string): void {
  respondedRequestKeys.add(respondKey);
  pruneRespondedRequestKeys();
  lastRespondAtByParent.set(parentId, Date.now());
}

async function missingOpenChannelGroupIds(announcementsGroupId: string): Promise<string[]> {
  const parent = get(squads).find((s) =>
    sameMlsGroupId(s.id, announcementsGroupId) ||
    sameMlsGroupId(getAnnouncementsChannel(s)?.groupId ?? '', announcementsGroupId),
  );
  const targets = openCustomChannelTargets(parent?.channels ?? []).map((ch) => ch.groupId);
  for (const row of get(pendingOpenChannelJoins)) {
    if (
      row.access === 'open' &&
      (sameMlsGroupId(row.parentId, announcementsGroupId) ||
        (parent && sameMlsGroupId(row.parentId, parent.id)))
    ) targets.push(row.groupId);
  }
  if (!targets.length) return [];
  const [joined, welcomes] = await Promise.all([listMlsGroups(), listPendingMlsWelcomes()]);
  const ready = new Set([
    ...joined.map((id) => id.trim().toLowerCase()),
    ...welcomes.map((welcome) => welcome.nostr_group_id.trim().toLowerCase()),
  ]);
  return [...new Set(targets.map((id) => id.trim().toLowerCase()))]
    .filter((id) => id && !ready.has(id));
}

/**
 * Broadcast a sync request on #announcements so online peers republish roster EVM, infra, and network.
 */
export async function requestSquadStateSync(announcementsGroupId: string): Promise<boolean> {
  const gid = announcementsGroupId.trim();
  if (!gid) return false;
  if (isSquadStateSyncInFlight(gid)) return false;
  const me = get(currentUser)?.npub?.trim();
  if (!me) return false;
  markSquadStateSyncInFlight(gid);
  try {
    try {
      await syncMlsGroupsNow(gid);
    } catch {
      /* still attempt publish */
    }
    let missingGroupIds: string[];
    try {
      missingGroupIds = await missingOpenChannelGroupIds(gid);
      if (missingGroupIds.length) await regenerateDeviceKeypackage();
    } catch (e) {
      console.warn('[squad-state-sync] cannot prepare missing-channel recovery', e);
      return false;
    }
    const requestId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `sync-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const json = formatSquadStateSyncRequest({
      parentId: gid,
      requestId,
      requesterNpub: me,
      missingGroupIds,
    });
    try {
      await sendDmMessage(gid, json, '', { virtualBucket: 'announcements' });
      return true;
    } catch (e) {
      console.warn('[squad-state-sync] request publish failed', e);
      return false;
    }
  } finally {
    clearSquadStateSyncInFlight(gid);
  }
}

/** Once per browser session after joining announcements — joiner stays passive. */
export async function maybeAutoRequestSquadStateSyncAfterJoin(
  announcementsGroupId: string,
): Promise<void> {
  const gid = announcementsGroupId.trim();
  if (!gid) return;
  const me = get(currentUser)?.npub?.trim();
  if (!me) return;
  const storageKey = autoRequestStorageKey(me, gid);
  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(storageKey)) {
      return;
    }
  } catch {
    /* private mode */
  }
  const ok = await requestSquadStateSync(gid);
  if (!ok) return;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(storageKey, '1');
    }
  } catch {
    /* ignore */
  }
}

/**
 * Peer response: republish this device's roster EVM, announcements-scoped infra, and network.
 * Fire-and-forget from MLS structured refresh; debounced per request / parent.
 */
export async function respondToSquadStateSyncRequest(
  content: string | null | undefined,
  groupId: string,
  authorNpub?: string | null,
): Promise<void> {
  const req = parseSquadStateSyncRequest(content);
  if (!req) return;
  const gid = groupId.trim();
  if (!gid || req.parent_id !== gid) return;
  const me = get(currentUser)?.npub?.trim();
  if (!me) return;
  if (req.requester_npub === me) return;
  const author = authorNpub?.trim() ?? '';
  if (!author || !sameMlsGroupId(author, req.requester_npub)) return;

  const parentId = req.parent_id;
  const respondKey = `${parentId}:${req.request_id}`;
  if (respondedRequestKeys.has(respondKey)) return;
  const last = lastRespondAtByParent.get(parentId) ?? 0;
  if (Date.now() - last < RESPOND_COOLDOWN_MS) return;

  const wantEvm = !req.requested?.length || req.requested.includes('evm');
  const wantInfra = !req.requested?.length || req.requested.includes('infra');
  const wantNetwork = !req.requested?.length || req.requested.includes('network');
  const wantRpc = !req.requested?.length || req.requested.includes('rpc');
  const wantChannels = !req.requested?.length || req.requested.includes('channels');
  const wantIdentity = !req.requested?.length || req.requested.includes('identity');
  const wantGovReplica = !req.requested?.length || req.requested.includes('gov_replica');
  const wantJoinInbox = !req.requested?.length || req.requested.includes('join_inbox');
  const wantTools = !req.requested?.length || req.requested.includes('tools');

  const parent =
    get(squads).find((s) => s.id === parentId) ??
    get(squads).find((s) => getAnnouncementsChannel(s)?.groupId === parentId);

  let anyOk = false;

  if (wantEvm) {
    try {
      const catalogId = parent?.id?.trim() && parent.id.trim() !== parentId ? parent.id.trim() : null;
      const snapOk = await publishSquadEvmRosterSnapshot(parentId, catalogId);
      if (snapOk) anyOk = true;
      /* unbound / no certs: omit EVM snapshot; still help with infra/network/channels */
    } catch (e) {
      console.warn('[squad-state-sync] EVM roster snapshot failed', e);
    }
  }

  if (wantInfra) {
    try {
      const rows = await listSquadInfra(parentId);
      for (const row of rows) {
        const canonical = row.canonicalRef?.trim();
        if (!canonical) continue;
        if (row.infraType === 'pacto_gov_wargame') {
          const rawPayload = row.providerPayload?.trim();
          if (!rawPayload) continue;
          let parsed: Record<string, unknown> = {};
          try {
            parsed = JSON.parse(rawPayload) as Record<string, unknown>;
          } catch {
            continue;
          }
          const round = typeof parsed.round === 'string' ? parsed.round.trim() : '';
          const gameSquadId =
            typeof parsed.gameSquadId === 'string' ? parsed.gameSquadId.trim() : '';
          const sponsor = typeof parsed.sponsor === 'string' ? parsed.sponsor.trim() : '';
          if (!round || !gameSquadId || !sponsor) continue;
          const retired =
            typeof parsed.retiredSponsor === 'string' ? parsed.retiredSponsor.trim() : '';
          await sendDmMessage(
            gid,
            buildAnnounceContent({
              type: ANNOUNCE_TYPE_WAR_GAME_UPDATED,
              payload: buildWarGameUpdatedPayload({
                parentId,
                action: warGameActionFromProviderPayload(rawPayload),
                topHatId: canonical,
                chain: row.chain || 'sepolia',
                providerPayload: rawPayload,
                round,
                gameSquadId,
                sponsor,
                retiredSponsor: retired || null,
                entryId: row.id,
              }),
            }),
            '',
            { virtualBucket: 'announcements' },
          );
          anyOk = true;
          continue;
        }
        const provider = squadInfraLegacyProvider(row.infraType);
        if (!isAnnouncementsGovernanceProvider(provider)) continue;
        const payload = {
          parent_id: parentId,
          provider,
          canonical_ref: canonical,
          chain: row.chain,
          entry_id: row.id,
          ...(row.providerPayload?.trim()
            ? { provider_payload: row.providerPayload }
            : {}),
          ...(row.pactoGovRevision?.trim()
            ? { pacto_gov_revision: row.pactoGovRevision }
            : {}),
        };
        await sendDmMessage(
          gid,
          buildAnnounceContent({
            type: ANNOUNCE_TYPE_GOVERNANCE_UPDATED,
            payload,
          }),
          '',
          { virtualBucket: 'announcements' },
        );
        anyOk = true;
      }
      // Infra requested but nothing to publish still counts as a handled attempt when list succeeded.
      if (!wantEvm && !wantNetwork && !wantRpc && !wantChannels && rows.length === 0) anyOk = true;
    } catch (e) {
      console.warn('[squad-state-sync] infra republish failed', e);
    }
  }

  if (wantNetwork) {
    try {
      const ok = await publishSquadNetworkUpdated(parentId);
      if (ok) anyOk = true;
    } catch (e) {
      console.warn('[squad-state-sync] network republish failed', e);
    }
  }

  if (wantGovReplica) {
    try {
      const rows = await listSquadGovReplica(parentId);
      for (const row of rows) {
        const snapshot = parseGovReplicaSnapshot(row.snapshotJson);
        if (!snapshot) continue;
        const kind = row.kind as GovernanceProcessKind;
        if (!['hats', 'qm_pending', 'ta_proposal', 'mutiny', 'crew_offboard'].includes(kind)) {
          continue;
        }
        const stack = row.stack as GovernanceProcessStack;
        if (stack !== 'pacto_gov' && stack !== 'pacto_gov_wargame') continue;
        await sendDmMessage(
          gid,
          buildAnnounceContent({
            type: ANNOUNCE_TYPE_GOVERNANCE_PROCESS_UPDATED,
            payload: {
              parent_id: parentId,
              kind,
              stack,
              round: row.round || undefined,
              block_number: String(row.blockNumber ?? 0),
              tx_hash: row.txHash || undefined,
              snapshot,
            },
          }),
          '',
          { virtualBucket: 'announcements' },
        );
        anyOk = true;
      }
    } catch (e) {
      console.warn('[squad-state-sync] gov replica republish failed', e);
    }
  }

  if (wantRpc) {
    try {
      const ok = await publishSquadRpcUpdated(parentId);
      if (ok) anyOk = true;
    } catch (e) {
      dmWarn('[squad-state-sync] rpc republish failed', e);
    }
  }

  if (wantIdentity && parent?.iconUrl?.trim()) {
    try {
      const ok = await publishSquadIdentityUpdated(parent);
      if (ok) anyOk = true;
    } catch (e) {
      console.warn('[squad-state-sync] identity republish failed', e);
    }
  }

  if (wantJoinInbox) {
    try {
      const state = await getJoinInboxState(parentId);
      if (state) {
        await sendDmMessage(gid, formatJoinInboxMeta(state), '', { virtualBucket: 'announcements' });
        anyOk = true;
      }
    } catch (e) {
      console.warn('[squad-state-sync] join inbox meta republish failed', e);
    }
  }

  let toolsOk = !wantTools;
  if (wantTools && parent) {
    try {
      await republishSquadTools(parent.id);
      toolsOk = true;
      anyOk = true;
    } catch (e) {
      console.warn('[squad-state-sync] tools republish failed', e);
    }
  }

  if (wantChannels) {
    if (parent) {
      try {
        const ok = await publishSquadChannelsCatalog(parent);
        if (ok) anyOk = true;
      } catch (e) {
        console.warn('[squad-state-sync] channels catalog republish failed', e);
      }

      const requester = req.requester_npub;
      const priv = await requireMySquadPrivilege(parentId, 'inviteAccept');
      if (!priv.ok) {
        console.warn('[squad-state-sync] open channel admit denied', priv.reason);
      } else {
        for (const ch of openCustomChannelTargets(parent.channels)) {
          const admitKey = `${req.request_id}:${ch.groupId}:${requester}`;
          if (channelAdmitKeys.has(admitKey) || channelAdmitInFlight.has(admitKey)) continue;
          channelAdmitInFlight.add(admitKey);
          try {
            const members = await getMlsGroupMembers(ch.groupId);
            const alreadyMember = (members.members ?? []).some((npub) =>
              sameMlsGroupId(npub, requester),
            );
            if (alreadyMember) {
              const missingLocally = req.missing_group_ids?.some((id) =>
                sameMlsGroupId(id, ch.groupId),
              );
              if (!missingLocally) {
                channelAdmitKeys.add(admitKey);
                pruneChannelAdmitKeys();
                continue;
              }
              if (members.pending_welcomes?.some((npub) => sameMlsGroupId(npub, requester))) {
                continue;
              }
              const admins = (members.admins ?? []).map((npub) => npub.trim().toLowerCase()).sort();
              const myIndex = admins.indexOf(me.toLowerCase());
              if (myIndex < 0) continue;
              // Every responder uses the same roster order before rotating an existing leaf.
              let earlierAdminCanRestore = !priv.active && myIndex > 0;
              if (priv.active) {
                for (const memberNpub of admins.slice(0, myIndex)) {
                  const decision = await decideSquadPrivilege({
                    parentId, memberNpub, action: 'inviteAccept',
                  });
                  if (decision.ok || decision.reason === 'rpc') {
                    earlierAdminCanRestore = true;
                    break;
                  }
                }
              }
              if (earlierAdminCanRestore) continue;
            }
            await inviteMemberToGroup(ch.groupId, requester, false, parentId);
            channelAdmitKeys.add(admitKey);
            pruneChannelAdmitKeys();
            const announcementsGroupId =
              getAnnouncementsChannel(parent)?.groupId?.trim() || parent.id.trim();
            try {
              await sendDmMessage(
                requester,
                formatChannelInSquadMessage({
                  type: 'channel_in_squad',
                  squadName: parent.name,
                  announcementsGroupId,
                  channelGroupId: ch.groupId,
                  channelName: ch.name,
                }),
              );
            } catch (e) {
              console.warn('[squad-state-sync] channel notify failed', e);
            }
            anyOk = true;
          } catch (e) {
            console.warn('[squad-state-sync] open channel admit failed', ch.groupId.slice(0, 12), e);
          } finally {
            channelAdmitInFlight.delete(admitKey);
          }
        }
      }
    }
  }

  if (anyOk && toolsOk) {
    markResponded(respondKey, parentId);
  }
}
