import type { CommonsJoinRequestDto } from '../commons/types';
import { admitMemberToSquad, type AdmitMemberResult } from '../parent/admit-member';
import {
  clearPendingAdmitForMember,
  enqueuePendingAdmit,
} from '../parent/pending-admit';
import type { Squad } from '../../stores/squads';
import { removePendingJoinRequest } from '../../stores/squad-join-requests';
import {
  clearJoinRequestRespondInFlight,
  isJoinRequestRespondInFlight,
  markJoinRequestRespondInFlight,
  respondToMlsJoinRequest,
} from './squad-join-mls';

export type AcceptJoinRequestResult =
  | { ok: true; admitted: true; requesterNpub: string }
  | { ok: true; admitted: false; requesterNpub: string }
  | { ok: false; error?: string };

/** Admit the requester, then mark the MLS join request accepted. */
export async function acceptJoinRequest(
  squad: Squad,
  request: CommonsJoinRequestDto,
): Promise<AcceptJoinRequestResult> {
  if (isJoinRequestRespondInFlight(request.eventId)) return { ok: false };
  markJoinRequestRespondInFlight(request.eventId);
  try {
    enqueuePendingAdmit({
      kind: 'join',
      parentId: squad.id,
      memberNpub: request.requesterNpub,
      requestId: request.eventId,
    });

    let admitResult: AdmitMemberResult;
    try {
      admitResult = await admitMemberToSquad({
        parent: squad,
        memberNpub: request.requesterNpub,
      });
    } catch (e) {
      const lastError = e instanceof Error ? e.message : String(e);
      enqueuePendingAdmit({
        kind: 'join',
        parentId: squad.id,
        memberNpub: request.requesterNpub,
        requestId: request.eventId,
        lastError,
        lastAttemptAt: Date.now(),
      });
      admitResult = {
        ok: false,
        announcementsOk: false,
        openChannelsInvited: 0,
        error: lastError,
      };
    }

    if (admitResult.ok) {
      clearPendingAdmitForMember(squad.id, request.requesterNpub);
    } else if (admitResult.error) {
      enqueuePendingAdmit({
        kind: 'join',
        parentId: squad.id,
        memberNpub: request.requesterNpub,
        requestId: request.eventId,
        lastError: admitResult.error,
        lastAttemptAt: Date.now(),
      });
    }

    const respondResult = await respondToMlsJoinRequest({
      requestId: request.eventId,
      squadId: request.squadId,
      status: 'accepted',
      callerOwnsInFlight: true,
    });
    if (!respondResult.ok) {
      return { ok: false, error: respondResult.error || undefined };
    }

    removePendingJoinRequest(squad.id, request.eventId);
    return admitResult.ok
      ? { ok: true, admitted: true, requesterNpub: request.requesterNpub }
      : { ok: true, admitted: false, requesterNpub: request.requesterNpub };
  } finally {
    clearJoinRequestRespondInFlight(request.eventId);
  }
}
