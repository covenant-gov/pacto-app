import {
  parseChannelInSquadMessage,
  parseSquadInviteMessage,
  type NostrProfile,
  type SquadInvitePayload,
} from '../api/nostr';
import { parseSquadInviteAccepted, parseSquadInviteDeclined } from '../squad/squad-outbound-invite';
import {
  parseWalletPeerInfoDecline,
  parseWalletPeerInfoGrant,
  parseWalletPeerInfoRemind,
  parseWalletPeerInfoRequest,
  parseWalletTxAnnouncement,
  parseWalletTxRequest,
  parseWalletTxRequestCancel,
  type WalletPeerInfoRequestPayload,
  type WalletTxAnnouncementPayload,
  type WalletTxRequestPayload,
} from '../wallet/dm-messages';
import {
  parseJoinInboxDm,
  parseJoinInboxResponseDm,
  type JoinInboxResponseDmDto,
} from '../squad/squad-join-mls';
import { summarizeStructuredMessageContent, type MessageFormatter } from '../messaging/structured-content-notice';
import { isHistoryGiftWrapContent, isHistoryRequestContent } from '../mls/channel-history-backfill';
import { getProfileAvatarSrc, getProfileDisplayName } from '../utils/profile';
import { get } from 'svelte/store';
import { t } from 'svelte-i18n';
import { stripTrackingMarkersEnabled } from '../../stores/strip-tracking-markers';
import { replyTargetExcerpt } from '../messaging/reply-quote';
import { resolveShownName, type ShownNameContext } from '../username/shown-name';
import { resolveInviteInviterNpub } from '../pacto-app-inbox';
import type { DmMessage } from '../../stores/dm';

export type ChannelInSquadPayload = NonNullable<ReturnType<typeof parseChannelInSquadMessage>>;
export type WalletPeerInfoGrantPayload = NonNullable<ReturnType<typeof parseWalletPeerInfoGrant>>;
export type WalletPeerInfoDeclinePayload = NonNullable<ReturnType<typeof parseWalletPeerInfoDecline>>;

export type DmMessagePresentation =
  | { kind: 'local-announcement' }
  | { kind: 'squad-invite'; payload: SquadInvitePayload }
  | { kind: 'squad-pair-invite'; payload: SquadInvitePayload }
  | { kind: 'wallet-peer-info-request'; payload: WalletPeerInfoRequestPayload }
  | { kind: 'wallet-peer-info-grant'; payload: WalletPeerInfoGrantPayload }
  | { kind: 'wallet-peer-info-decline'; payload: WalletPeerInfoDeclinePayload }
  | { kind: 'wallet-tx-request'; payload: WalletTxRequestPayload }
  | { kind: 'wallet-tx-announcement'; payload: WalletTxAnnouncementPayload }
  | { kind: 'join-inbox-response'; payload: JoinInboxResponseDmDto }
  /** Protocol / echo / MLS leftover — do not render in 1:1 threads. */
  | { kind: 'hidden' }
  | { kind: 'plain' };

export function resolveDmMessagePresentation(msg: DmMessage): DmMessagePresentation {
  if (msg.is_local_announcement) return { kind: 'local-announcement' };
  const content = msg.content ?? '';
  // Channel joins are under-the-hood; never show as invite cards or notice bars.
  if (parseChannelInSquadMessage(content)) return { kind: 'hidden' };
  if (isHistoryGiftWrapContent(content) || isHistoryRequestContent(content)) return { kind: 'hidden' };
  if (parseSquadInviteAccepted(content)) return { kind: 'hidden' };
  if (parseSquadInviteDeclined(content)) return { kind: 'hidden' };
  const invite = parseSquadInviteMessage(content);
  if (invite) {
    return invite.kind === 'squad-pair'
      ? { kind: 'squad-pair-invite', payload: invite }
      : { kind: 'squad-invite', payload: invite };
  }
  const walletPeerInfoRequest = parseWalletPeerInfoRequest(content);
  if (walletPeerInfoRequest) return { kind: 'wallet-peer-info-request', payload: walletPeerInfoRequest };
  const walletPeerInfoGrant = parseWalletPeerInfoGrant(content);
  if (walletPeerInfoGrant) return { kind: 'wallet-peer-info-grant', payload: walletPeerInfoGrant };
  const walletPeerInfoDecline = parseWalletPeerInfoDecline(content);
  if (walletPeerInfoDecline) return { kind: 'wallet-peer-info-decline', payload: walletPeerInfoDecline };
  if (parseWalletPeerInfoRemind(content) || parseWalletTxRequestCancel(content)) return { kind: 'hidden' };
  const walletTxRequest = parseWalletTxRequest(content);
  if (walletTxRequest) return { kind: 'wallet-tx-request', payload: walletTxRequest };
  const walletTxAnnouncement = parseWalletTxAnnouncement(content);
  if (walletTxAnnouncement) return { kind: 'wallet-tx-announcement', payload: walletTxAnnouncement };
  const joinInboxResponse = parseJoinInboxResponseDm(content);
  if (joinInboxResponse) return { kind: 'join-inbox-response', payload: joinInboxResponse };
  // Outbound Commons join echo to the Join inbox — response card is the useful one.
  if (parseJoinInboxDm(content)) return { kind: 'hidden' };
  // MLS-only structured leftovers that leak into a 1:1 thread: hide, do not label-bar.
  if (summarizeStructuredMessageContent(content, get(t))) return { kind: 'hidden' };
  return { kind: 'plain' };
}

export function inviteInviterNpub(msg: DmMessage, threadId: string): string | null {
  const content = msg.content ?? '';
  const resolved = resolveInviteInviterNpub(msg, threadId, content);
  return resolved?.startsWith('npub1') ? resolved : null;
}

export function getInviterDisplayFromNpub(
  inviterNpub: string | null | undefined,
  profilesMap: Record<string, NostrProfile | undefined>,
  tFn: MessageFormatter = get(t),
  chain?: ShownNameContext | null,
): { inviterName: string; inviterAvatarSrc: string | null } {
  if (!inviterNpub) return { inviterName: tFn('messaging.message.someone'), inviterAvatarSrc: null };
  const profile = profilesMap[inviterNpub];
  const inviterName = resolveShownName({ npub: inviterNpub, profile: profile ?? null, chain }).name;
  const inviterAvatarSrc = profile ? getProfileAvatarSrc(profile) : null;
  return { inviterName, inviterAvatarSrc };
}

export function getInviterDisplay(
  msg: DmMessage,
  activeDmId: string | null,
  profilesMap: Record<string, NostrProfile | undefined>,
  chain?: ShownNameContext | null,
): { inviterName: string; inviterAvatarSrc: string | null } {
  const otherNpub = msg.mine ? activeDmId : msg.npub ?? activeDmId;
  return getInviterDisplayFromNpub(otherNpub, profilesMap, get(t), chain);
}

export function isInvitePresentation(p: DmMessagePresentation): boolean {
  return p.kind === 'squad-invite' || p.kind === 'squad-pair-invite';
}

export function buildPlainMessageProps(
  msg: DmMessage,
  threadNpub: string,
  profilesMap: Record<string, NostrProfile | undefined>,
  currentUserNpub: string | undefined,
  stripTracking: boolean = get(stripTrackingMarkersEnabled),
  tFn: MessageFormatter = get(t),
  chain?: ShownNameContext | null,
) {
  const currentUserProfile = currentUserNpub ? profilesMap[currentUserNpub] : null;
  const base = {
    id: msg.id,
    authorName: '',
    authorNpub: '',
    replyAuthorNpub: '',
    content: msg.content,
    timestamp: new Date(msg.at).toISOString(),
    avatar: '',
    replyToId: msg.replied_to && msg.replied_to.length > 0 ? msg.replied_to : undefined,
    replyAuthorName: undefined as string | undefined,
    replyPreview: undefined as string | undefined,
    reactions: msg.reactions,
    attachments: msg.attachments,
    previewMetadata: msg.preview_metadata,
    pending: msg.pending,
    failed: msg.failed,
  };
  const nameFor = (personNpub: string, profile: NostrProfile | null | undefined) =>
    resolveShownName({
      npub: personNpub,
      profile,
      chain: { ...chain, selfNpub: currentUserNpub },
    }).name;
  if (msg.mine) {
    base.authorName = tFn('messaging.message.authorYou');
    base.avatar = getProfileAvatarSrc(currentUserProfile) ?? '';
  } else {
    const senderNpub = msg.npub ?? threadNpub;
    const senderProfile = senderNpub ? profilesMap[senderNpub] : null;
    base.authorNpub = senderNpub ?? '';
    base.authorName = senderNpub ? nameFor(senderNpub, senderProfile) : getProfileDisplayName(senderProfile);
    base.avatar = getProfileAvatarSrc(senderProfile) ?? '';
  }
  if (base.replyToId) {
    const replyNpub = msg.replied_to_npub ?? undefined;
    const replyIsSelf = !!(replyNpub && currentUserNpub && replyNpub === currentUserNpub);
    base.replyAuthorNpub = replyNpub && !replyIsSelf ? replyNpub : '';
    base.replyAuthorName = replyIsSelf
      ? tFn('messaging.message.authorYou')
      : replyNpub
        ? nameFor(replyNpub, profilesMap[replyNpub] ?? null)
        : tFn('messaging.message.replyUnknown');
    base.replyPreview = replyTargetExcerpt(
      msg.replied_to_content,
      msg.replied_to_has_attachment === true,
      stripTracking,
      {
        attachment: tFn('messaging.message.attachment'),
        fallback: tFn('messaging.message.messageFallback'),
      },
    );
  }
  return base;
}

/** Outbound relay delivery: failed wins over pending; otherwise no status copy. */
export function outboundDeliveryLabel(
  msg: { pending?: boolean; failed?: boolean },
  tFn: MessageFormatter = get(t)
): string | null {
  if (msg.failed) return tFn('messaging.message.notDelivered');
  if (msg.pending) return tFn('messaging.message.sending');
  return null;
}
