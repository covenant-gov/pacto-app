import { get } from 'svelte/store';
import { t } from 'svelte-i18n';
import type { CatchUpInlineAction } from './inline-action';
import { acceptJoinRequest } from '../squad/accept-join-request';
import { bindDefaultSquadSigner } from '../squad/squad-roster-binding';
import { clearDeferredSquadRosterKeyChoice } from '../squad/squad-roster-key-choice';
import { announcementsGroupIdForSquad, setPersonalAlertNeeded } from '../../stores/squad-hub-alerts';
import { pendingJoinRequestsBySquadId } from '../../stores/squad-join-requests';
import { squadInfraByParentId, squads, type Squad } from '../../stores/squads';
import { requireBackupVerified } from '../../stores/backup-verification';
import { getInvokeErrorMessage } from '../utils/tauri-errors';
import { parseSupportedChainId } from '../wallet/chains';
import { pactoGovInfraRow } from '../governance/api/squad-infra';
import { getSquadCapabilities } from '../governance/api/squad-admin';
import {
  listTreasuryProposals,
  treasuryAuthorityCaptainVote,
  treasuryAuthorityCrewVote,
  treasuryAuthorityExecute,
} from '../governance/api/treasury';
import { mutinyCastVote, mutinyExecute, getMutinyStatus } from '../governance/api/mutiny';
import {
  getQuartermasterStatus,
  quartermasterCrewOffboardVote,
  quartermasterExecuteAddCrew,
  quartermasterExecuteOffboard,
  quartermasterExecuteRemoveCrew,
} from '../governance/api/quartermaster';
import { parsePactoGovProviderPayload } from '../governance/pacto-gov-payload';
import {
  gatePermissionlessSigner,
  gateQuartermasterExecute,
  gateRequiresCaptain,
  gateRequiresCrew,
  resolveGovernancePrivilege,
  type CtaGate,
  type GovernancePrivilege,
} from '../governance/governance-privilege';
import { isCrewOffboardActive } from '../governance/crew-offboard';
import { isMutinyActive } from '../governance/gov-proposal-lists';
import { hasTreasuryProposalCalldata } from '../governance/treasury-proposal-calldata';
import { runGovWriteInBackground } from '../governance/gov-write-background';
import { getJoinInboxState } from '../squad/join-inbox';
import { resolveOneCatchUpEntry } from '../../stores/catch-up';

const UNAVAILABLE = 'notifications.catchup.actionUnavailable';

export type InlineActionOutcome = {
  ok: boolean;
  /** Chain write is in flight. The row clears when that write confirms. */
  deferred?: boolean;
  toastKey?: string;
  toastValues?: Record<string, string | number>;
  message?: string;
};

type GovCtx = {
  network: string;
  parentId: string;
  treasuryAuthority: string;
  quartermaster: string;
  mutinyModule: string;
  privilege: GovernancePrivilege;
};

function unavailable(): InlineActionOutcome {
  return { ok: false, toastKey: UNAVAILABLE };
}

function deferred(): InlineActionOutcome {
  return { ok: true, deferred: true };
}

function handOff(
  sourceEventId: string | undefined,
  labelKey: string,
  actionKey: string,
  ctx: GovCtx,
  job: () => Promise<unknown>,
): InlineActionOutcome {
  const started = runGovWriteInBackground({
    label: get(t)(labelKey),
    parentId: ctx.parentId,
    actionKey,
    network: ctx.network,
    job,
    onSettled: () => {
      const id = sourceEventId?.trim();
      if (id) void resolveOneCatchUpEntry(id);
    },
  });
  if (!started) return { ok: false };
  return deferred();
}

function crewExecKey(kind: 'crew_add' | 'crew_remove', address: string): string {
  const addr = address.trim().toLowerCase();
  return `${kind}:exec:${kind}:${addr}`;
}

function blocked(gate: CtaGate): InlineActionOutcome | null {
  if (gate.enabled) return null;
  return { ok: false, toastKey: gate.reason || UNAVAILABLE };
}

async function loadGov(parentId: string): Promise<GovCtx | null> {
  const rows = get(squadInfraByParentId)[parentId] ?? [];
  const govRow = pactoGovInfraRow(rows);
  const payload = parsePactoGovProviderPayload(govRow?.providerPayload);
  if (!govRow || !payload) return null;
  const network = parseSupportedChainId(govRow.chain);
  const capabilities = await getSquadCapabilities(parentId, network);
  const privilege = resolveGovernancePrivilege({
    myAddress: capabilities.rosterAddress,
    safeAddress: payload.safe,
    captainWearers: null,
    crewWearers: null,
    capabilities,
  });
  return {
    network,
    parentId,
    treasuryAuthority: payload.treasuryAuthority?.trim() ?? '',
    quartermaster: payload.quartermaster?.trim() ?? '',
    mutinyModule: payload.mutinyModule?.trim() ?? '',
    privilege,
  };
}

async function rosterFrozen(ctx: GovCtx): Promise<boolean> {
  if (ctx.mutinyModule) {
    const status = await getMutinyStatus({
      network: ctx.network,
      mutinyModule: ctx.mutinyModule,
      parentId: ctx.parentId,
    });
    if (isMutinyActive(status)) return true;
  }
  if (ctx.quartermaster) {
    const qm = await getQuartermasterStatus({
      network: ctx.network,
      quartermaster: ctx.quartermaster,
      parentId: ctx.parentId,
    });
    if (isCrewOffboardActive(qm)) return true;
  }
  return false;
}

function findJoin(eventId: string): { squad: Squad; request: Parameters<typeof acceptJoinRequest>[1] } | null {
  const bySquad = get(pendingJoinRequestsBySquadId);
  for (const squad of get(squads)) {
    const request = (bySquad[squad.id] ?? []).find((row) => row.eventId === eventId);
    if (request) return { squad, request };
  }
  return null;
}

async function runGov(
  action: CatchUpInlineAction,
  sourceEventId: string | undefined,
): Promise<InlineActionOutcome> {
  if (action.kind === 'accept-invite') return unavailable();
  if (action.kind === 'share-address' || action.kind === 'accept-join') return unavailable();

  const ctx = await loadGov(action.parentId);
  if (!ctx) return unavailable();

  switch (action.kind) {
    case 'crew-vote': {
      if (!ctx.treasuryAuthority) return unavailable();
      if (!requireBackupVerified()) return { ok: false };
      const gate = blocked(gateRequiresCrew(ctx.privilege));
      if (gate) return gate;
      return handOff(
        sourceEventId,
        action.support ? 'governance.action.crewYea' : 'governance.action.crewNay',
        `treasury-crew-vote:${action.proposalId}`,
        ctx,
        () =>
          treasuryAuthorityCrewVote({
            network: ctx.network,
            parentId: ctx.parentId,
            treasuryAuthority: ctx.treasuryAuthority,
            proposalId: action.proposalId,
            support: action.support,
          }),
      );
    }
    case 'captain-vote': {
      if (!ctx.treasuryAuthority) return unavailable();
      const gate = blocked(gateRequiresCaptain(ctx.privilege));
      if (gate) return gate;
      return handOff(
        sourceEventId,
        action.support ? 'governance.action.captainApprove' : 'governance.action.captainVeto',
        `treasury-captain-vote:${action.proposalId}`,
        ctx,
        () =>
          treasuryAuthorityCaptainVote({
            network: ctx.network,
            parentId: ctx.parentId,
            treasuryAuthority: ctx.treasuryAuthority,
            proposalId: action.proposalId,
            support: action.support,
          }),
      );
    }
    case 'mutiny-vote': {
      if (!ctx.mutinyModule) return unavailable();
      const gate = blocked(gateRequiresCrew(ctx.privilege));
      if (gate) return gate;
      return handOff(sourceEventId, 'governance.action.mutinyVote', `mutiny-vote:${action.mutinyId}`, ctx, () =>
        mutinyCastVote({
          network: ctx.network,
          parentId: ctx.parentId,
          mutinyModule: ctx.mutinyModule,
          mutinyId: action.mutinyId,
        }),
      );
    }
    case 'offboard-vote': {
      if (!ctx.quartermaster) return unavailable();
      if (!requireBackupVerified()) return { ok: false };
      const gate = blocked(gateRequiresCrew(ctx.privilege));
      if (gate) return gate;
      return handOff(
        sourceEventId,
        action.support ? 'governance.action.voteYea' : 'governance.action.voteNay',
        `offboard-vote:${action.offboardId}`,
        ctx,
        () =>
          quartermasterCrewOffboardVote({
            network: ctx.network,
            parentId: ctx.parentId,
            quartermaster: ctx.quartermaster,
            offboardId: action.offboardId,
            support: action.support,
          }),
      );
    }
    case 'mint-hat':
    case 'execute-remove-crew': {
      if (!ctx.quartermaster) return unavailable();
      const gate = blocked(gateQuartermasterExecute(ctx.privilege, await rosterFrozen(ctx)));
      if (gate) return gate;
      if (action.kind === 'mint-hat') {
        return handOff(
          sourceEventId,
          'governance.action.executeAdd',
          crewExecKey('crew_add', action.candidate),
          ctx,
          () =>
            quartermasterExecuteAddCrew({
              network: ctx.network,
              parentId: ctx.parentId,
              quartermaster: ctx.quartermaster,
              candidate: action.candidate,
            }),
        );
      }
      return handOff(
        sourceEventId,
        'governance.action.executeRemove',
        crewExecKey('crew_remove', action.crew),
        ctx,
        () =>
          quartermasterExecuteRemoveCrew({
            network: ctx.network,
            parentId: ctx.parentId,
            quartermaster: ctx.quartermaster,
            crew: action.crew,
          }),
      );
    }
    case 'execute-treasury': {
      if (!ctx.treasuryAuthority) return unavailable();
      const gate = blocked(gatePermissionlessSigner(ctx.privilege));
      if (gate) return gate;
      const proposals = await listTreasuryProposals({
        network: ctx.network,
        treasuryAuthority: ctx.treasuryAuthority,
        parentId: ctx.parentId,
      });
      const proposal = proposals.find((row) => row.proposalId === action.proposalId);
      if (!proposal || !hasTreasuryProposalCalldata(proposal.dataHex)) return unavailable();
      return handOff(sourceEventId, 'governance.action.execute', `treasury-exec:${action.proposalId}`, ctx, () =>
        treasuryAuthorityExecute({
          network: ctx.network,
          parentId: ctx.parentId,
          treasuryAuthority: ctx.treasuryAuthority,
          proposalId: action.proposalId,
          dataHex: proposal.dataHex,
        }),
      );
    }
    case 'execute-mutiny': {
      if (!ctx.mutinyModule) return unavailable();
      const gate = blocked(gatePermissionlessSigner(ctx.privilege));
      if (gate) return gate;
      return handOff(sourceEventId, 'governance.action.executeMutiny', `mutiny-exec:${action.mutinyId}`, ctx, () =>
        mutinyExecute({
          network: ctx.network,
          parentId: ctx.parentId,
          mutinyModule: ctx.mutinyModule,
          mutinyId: action.mutinyId,
        }),
      );
    }
    case 'execute-offboard': {
      if (!ctx.quartermaster) return unavailable();
      const gate = blocked(gatePermissionlessSigner(ctx.privilege));
      if (gate) return gate;
      return handOff(
        sourceEventId,
        'governance.action.executeOffboard',
        `offboard-exec:${action.offboardId}`,
        ctx,
        () =>
          quartermasterExecuteOffboard({
            network: ctx.network,
            parentId: ctx.parentId,
            quartermaster: ctx.quartermaster,
            offboardId: action.offboardId,
          }),
      );
    }
    default:
      return unavailable();
  }
}

/** Runs one classified action. Gov writes clear the row only after confirmation. */
export async function runCatchUpInlineAction(
  action: CatchUpInlineAction,
  sourceEventId?: string,
): Promise<InlineActionOutcome> {
  try {
    if (action.kind === 'share-address') {
      const squad = get(squads).find((row) => row.id === action.parentId);
      const groupId = squad ? announcementsGroupIdForSquad(squad) : null;
      if (!groupId) return unavailable();
      const ok = await bindDefaultSquadSigner(groupId);
      if (!ok) return { ok: false, toastKey: 'messaging.squadRosterKey.defaultError' };
      clearDeferredSquadRosterKeyChoice(action.parentId);
      setPersonalAlertNeeded(action.parentId, false);
      return { ok: true, toastKey: 'messaging.squadRosterKey.defaultSuccess' };
    }

    if (action.kind === 'accept-join') {
      const found = findJoin(action.eventId);
      if (!found) return unavailable();
      const inbox = await getJoinInboxState(found.squad.id);
      if (!inbox?.iAmHolder || !inbox.hasLocalSecret) return unavailable();
      const result = await acceptJoinRequest(found.squad, found.request);
      if (!result.ok) {
        return result.error ? { ok: false, message: result.error } : unavailable();
      }
      if (!result.admitted) return { ok: true, toastKey: 'squad.joinRequests.approvedPendingToast' };
      const [{ profiles }, { currentUser }, { peerUsernameClaims }, { usernameState }, { resolveShownName }] =
        await Promise.all([
          import('../../stores/profiles'),
          import('../../stores/auth-session'),
          import('../../stores/peer-username'),
          import('../../stores/username'),
          import('../username/shown-name'),
        ]);
      const name = resolveShownName({
        npub: result.requesterNpub,
        profile: get(profiles)[result.requesterNpub] ?? null,
        chain: {
          selfNpub: get(currentUser)?.npub,
          usernameState: get(usernameState),
          peerClaims: get(peerUsernameClaims),
        },
      }).name;
      return { ok: true, toastKey: 'squad.joinRequests.joinToast', toastValues: { name } };
    }

    if (action.kind === 'accept-invite') return unavailable();
    return await runGov(action, sourceEventId);
  } catch (e) {
    return {
      ok: false,
      message: getInvokeErrorMessage(e, get(t)(UNAVAILABLE)),
    };
  }
}
