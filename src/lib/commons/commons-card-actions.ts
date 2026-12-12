import { get } from 'svelte/store';
import { sendDmMessage } from '../api/nostr';
import { getInvokeErrorMessage } from '../utils/tauri-errors';
import type { CommonsBroadcastDto } from './types';
import {
  clearJoinRequestRecord,
  clearJoinRequestInFlight,
  commonsJoinRequestBlockReason,
  isJoinRequestInFlight,
  markJoinRequestInFlight,
  recordJoinRequestSent,
  squadIdFromBroadcast,
} from './commons-join-request';
import { formatJoinInboxDm } from '../squad/squad-join-mls';
import { activeTopNavTab, activeView } from '../../stores/navigation';
import {
  activeDmId,
  activeDmTab,
  blockedDmNpubs,
  composingNewChat,
  dmChatsByNpub,
  dmSidebarCategoryForNpub,
  dmTabForCategory,
  newChatDraftNpub,
  newChatDraftMessage,
  pinnedDmNpubs,
} from '../../stores/dm';
import { loadProfile } from '../../stores/profiles';
import { t } from 'svelte-i18n';

/**
 * Open an existing DM thread with the author, or the New Chat compose view with a
 * partial greeting when no thread exists yet.
 */
export function openCommonsUserDmRequest(authorNpub: string, displayName?: string): void {
  if (!authorNpub.startsWith('npub1')) return;
  // Blocked peers stay out of the DM sidebar; do not navigate into a stranded thread.
  if (get(blockedDmNpubs).has(authorNpub)) return;

  const chats = get(dmChatsByNpub);
  if (authorNpub in chats) {
    newChatDraftNpub.set('');
    newChatDraftMessage.set('');
    composingNewChat.set(false);
    activeDmId.set(authorNpub);
    activeDmTab.set(
      dmTabForCategory(dmSidebarCategoryForNpub(authorNpub, chats, get(pinnedDmNpubs))),
    );
    activeTopNavTab.set('dms');
    activeView.set('hub');
    void loadProfile(authorNpub);
    return;
  }

  const name = displayName?.trim();
  newChatDraftNpub.set(authorNpub);
  newChatDraftMessage.set(name ? `Hi ${name}, ` : 'Hi, ');
  activeDmId.set(null);
  composingNewChat.set(true);
  activeTopNavTab.set('dms');
  activeView.set('hub');
  void loadProfile(authorNpub);
}

/** Send a structured join request DM to the Join inbox (card author). */
export async function sendCommonsJoinRequest(
  broadcast: CommonsBroadcastDto,
  requesterNpub: string,
  localSquadIds: string[]
): Promise<{ ok: true } | { ok: false; error: string }> {
  const squadId = squadIdFromBroadcast(broadcast);
  if (isJoinRequestInFlight(squadId)) {
    return { ok: true };
  }
  const blockReason = commonsJoinRequestBlockReason(broadcast, requesterNpub, localSquadIds);
  if (blockReason) {
    return { ok: false, error: blockReason };
  }

  const inboxNpub = broadcast.authorNpub?.trim() ?? '';
  if (!inboxNpub.startsWith('npub1')) {
    return { ok: false, error: get(t)('commons.errors.joinInboxAuthorMissing') };
  }

  if (!squadId) {
    return { ok: false, error: get(t)('commons.errors.missingSquadId') };
  }

  const requestId = crypto.randomUUID();
  const content = formatJoinInboxDm({
    requestId,
    squadId,
    squadName: broadcast.squadName ?? 'Squad',
    broadcastEventId: broadcast.eventId,
  });
  markJoinRequestInFlight(squadId);
  recordJoinRequestSent({
    requestId,
    squadId,
    squadName: broadcast.squadName ?? 'Squad',
    inboxNpub,
    broadcastEventId: broadcast.eventId,
    sentAt: Math.floor(Date.now() / 1000),
  });
  try {
    await sendDmMessage(inboxNpub, content);
    return { ok: true };
  } catch (e: unknown) {
    clearJoinRequestRecord(squadId, requestId);
    return { ok: false, error: getInvokeErrorMessage(e, get(t)('commons.errors.sendJoinRequestFailed')) };
  } finally {
    clearJoinRequestInFlight(squadId);
  }
}
