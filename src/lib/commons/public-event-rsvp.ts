import {
  publishCommonsPublicEventRsvp,
  recordCommonsPublicEventRsvp,
  type CommonsPublicEventDto,
} from '../api/commons-events';
import { sendDmMessage } from '../api/nostr';
import { JOIN_INBOX_DM_SCHEMA } from '../squad/squad-join-mls';

export type PublicEventRsvpStatus = 'accepted' | 'declined' | 'tentative';

/** Publish kind 31925, record locally, and DM the Join inbox for an in-person accept. */
export async function submitPublicEventRsvp(
  event: CommonsPublicEventDto,
  status: PublicEventRsvpStatus
): Promise<void> {
  await publishCommonsPublicEventRsvp({
    eventId: event.eventId,
    dTag: event.dTag,
    authorPubkeyHex: event.authorPubkey,
    kind: event.kind,
    status,
  });
  await recordCommonsPublicEventRsvp(event.eventId, status);
  if (status === 'accepted' && event.place === 'offline') {
    const content = JSON.stringify({
      schema: JOIN_INBOX_DM_SCHEMA,
      type: 'public_event_rsvp',
      requestId: crypto.randomUUID(),
      squadId: event.squadId,
      squadName: event.squadName ?? event.squadId,
      broadcastEventId: event.eventId,
      publicEventD: event.dTag,
      mlsEventId: event.mlsEventId,
    });
    try {
      await sendDmMessage(event.authorNpub, content);
    } catch {
      // RSVP on relays still counts; inbox DM is best-effort for the approval queue.
    }
  }
}
