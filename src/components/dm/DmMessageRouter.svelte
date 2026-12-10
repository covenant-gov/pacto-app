<script lang="ts">
  import Message from './Message.svelte';
  import InviteCard from './InviteCard.svelte';
  import WalletTxRequestCard from '../wallet/WalletTxRequestCard.svelte';
  import WalletTxAnnouncementCard from '../wallet/WalletTxAnnouncementCard.svelte';
  import WalletPeerExchangeCard from '../wallet/WalletPeerExchangeCard.svelte';
  import type { WalletPeerInfoRequestPayload } from '../../lib/wallet/dm-messages';
  import { profiles } from '../../stores/profiles';
  import { peerUsernameClaims, ensureShownName } from '../../stores/peer-username';
  import { usernameState } from '../../stores/username';
  import { stripTrackingMarkersEnabled } from '../../stores/strip-tracking-markers';
  import { currentUser } from '../../stores/auth-session';
  import { showToast } from '../../stores/toast';
  import { t } from 'svelte-i18n';
  import {
    acceptedSquadInviteIds,
    declinedSquadInviteIds,
    declinedWalletTxRequestMessageIds,
    acceptedWalletPeerInfoRequestMessageIds,
    declinedWalletPeerInfoRequestMessageIds,
    walletSidebarOpen,
    walletSendPrefillFromRequest,
    type DmMessage,
  } from '../../stores/app';
  import { pendingSquadAdmissions } from '../../stores/pending-squad-admission';
  import { squadInviteResolvedByMembership } from '../../lib/invites/accept-invite';
  import {
    resolveDmMessagePresentation,
    inviteInviterNpub,
    getInviterDisplayFromNpub,
    getInviterDisplay,
    isInvitePresentation,
    buildPlainMessageProps,
  } from '../../lib/dm/resolve-dm-message-presentation';
  import { shouldShowWalletPeerGrantCard } from '../../lib/wallet/wallet-peer-exchange';
  import { isWalletTxAnnouncementOnChainPending } from '../../lib/wallet/dm-messages';
  import {
    isPaymentRequestCancelled,
    peerInfoGroup,
    peerInfoRemindLastAt,
  } from '../../lib/wallet/dm-wallet-requests';
  import { muteWalletPeerInfo, walletPeerInfoMutedNpubs } from '../../stores/wallet-peer-info-mute';
  import { reactToMessage } from '../../lib/api/nostr';
  import { requestSquadRejoinForInvite } from '../../lib/squad/squad-rejoin';
  import { clearPendingReactions } from '../../lib/messaging/reactions';
  import { editableUntil, type MessageEditRequest } from '../../lib/messaging/message-edit';
  import { submitMessageEdit } from '../../lib/messaging/submit-message-edit';

  interface Props {
    msg: DmMessage;
    npub: string;
    contactDisplayName: string;
    /** Full thread — used to decide which wallet peer grant cards to show. */
    threadMessages: DmMessage[];
    fulfilledWalletRequestIds: ReadonlySet<string>;
    acceptingSquadInviteId?: string | null;
    acceptingChannelInSquadId?: string | null;
    acceptingWalletPeerInfoRequestId?: string | null;
    onAcceptSquadInvite?: (msg: DmMessage, groupId: string) => void;
    onAcceptChannelInSquad?: (
      msg: DmMessage,
      payload: { channelGroupId: string; announcementsGroupId: string; channelName: string }
    ) => void;
    onDeclineSquad?: (msg: DmMessage) => void;
    onDeclineChannelInSquad?: (msg: DmMessage) => void;
    onAcceptWalletPeerInfoRequest?: (
      msg: DmMessage,
      payload: WalletPeerInfoRequestPayload
    ) => void | Promise<void>;
    onDeclineWalletPeerInfoRequest?: (
      msg: DmMessage,
      payload: WalletPeerInfoRequestPayload
    ) => void | Promise<void>;
    onCancelWalletPeerInfoRequest?: (requestId: string) => void | Promise<void>;
    onRemindWalletPeerInfoRequest?: (requestId: string) => void | Promise<void>;
    onCancelWalletTxRequest?: (requestId: string) => void | Promise<void>;
    onOpenInviterChat?: (inviterNpub: string) => void;
    onReply?: (messageId: string) => void;
    /** Nest under previous same-author plain message (hide avatar/header). */
    compact?: boolean;
    editRequest?: MessageEditRequest | null;
  }

  let {
    msg,
    npub,
    contactDisplayName,
    threadMessages,
    fulfilledWalletRequestIds,
    acceptingSquadInviteId = null,
    acceptingWalletPeerInfoRequestId = null,
    onAcceptSquadInvite = () => {},
    onDeclineSquad = () => {},
    onAcceptWalletPeerInfoRequest = () => {},
    onDeclineWalletPeerInfoRequest = () => {},
    onCancelWalletPeerInfoRequest = () => {},
    onRemindWalletPeerInfoRequest = () => {},
    onCancelWalletTxRequest = () => {},
    onOpenInviterChat,
    onReply = () => {},
    compact = false,
    editRequest = null,
  }: Props = $props();

  let presentation = $derived(resolveDmMessagePresentation(msg));
  const shownChain = $derived({
    selfNpub: $currentUser?.npub,
    usernameState: $usernameState,
    peerClaims: $peerUsernameClaims,
  });
  let inviterNpubForCard = $derived(isInvitePresentation(presentation) ? inviteInviterNpub(msg, npub) : null);
  let inviterDisplay = $derived(
    isInvitePresentation(presentation)
      ? getInviterDisplayFromNpub(inviterNpubForCard, $profiles, $t, shownChain)
      : { inviterName: '', inviterAvatarSrc: null }
  );
  let openInviter = $derived(
    !msg.mine && inviterNpubForCard && inviterNpubForCard !== npub && onOpenInviterChat
      ? () => onOpenInviterChat!(inviterNpubForCard!)
      : undefined
  );

  $effect(() => {
    for (const id of [msg.npub, npub, inviterNpubForCard, msg.replied_to_npub]) {
      if (id) ensureShownName(id);
    }
  });

  async function onReact(messageId: string, emoji: string) {
    try {
      await reactToMessage(messageId, npub, emoji);
    } catch (e: unknown) {
      clearPendingReactions(messageId);
      showToast(e instanceof Error ? e.message : $t('errors.dm.reactionFailed'));
    }
  }

  async function requestRestore(groupId: string) {
    try {
      if (await requestSquadRejoinForInvite(groupId)) return;
    } catch {
      /* fall through to the failure toast */
    }
    showToast($t('messaging.inviteCard.requestRestoreFailed'));
  }

  function onCopy(_messageId: string, text: string) {
    if (!navigator.clipboard) {
      showToast($t('errors.dm.copyUnavailable'));
      return;
    }
    navigator.clipboard.writeText(text).catch(() => showToast($t('errors.dm.copyFailed')));
  }
</script>

{#if presentation.kind === 'hidden'}
  <!-- Protocol / echo / duplicate — not shown in 1:1 threads. -->
{:else if presentation.kind === 'local-announcement'}
  <div class="dm-thread-announcement" role="status">{msg.content}</div>
{:else if presentation.kind === 'squad-invite' || presentation.kind === 'squad-pair-invite'}
  {@const inviteStatus = $acceptedSquadInviteIds.includes(msg.id)
    ? 'accepted'
    : $declinedSquadInviteIds.includes(msg.id)
      ? 'declined'
      : squadInviteResolvedByMembership(presentation.payload.groupId)
        ? 'accepted'
        : $pendingSquadAdmissions.some(
              (p) =>
                p.messageId === msg.id ||
                p.groupId.trim().toLowerCase() === presentation.payload.groupId.trim().toLowerCase()
            )
          ? 'joining'
          : 'pending'}
  <InviteCard
    variant={presentation.kind === 'squad-pair-invite' ? 'squad-pair' : 'squad'}
    squadName={presentation.payload.squadName}
    memberSquads={presentation.payload.pairedSquads ?? []}
    isMine={msg.mine}
    inviterName={inviterDisplay.inviterName}
    inviterAvatarSrc={inviterDisplay.inviterAvatarSrc}
    squadIconUrl={presentation.payload.iconUrl}
    squadId={presentation.payload.groupId}
    status={inviteStatus}
    accepting={acceptingSquadInviteId === msg.id}
    onAccept={() => onAcceptSquadInvite(msg, presentation.payload.groupId)}
    onDecline={() => onDeclineSquad(msg)}
    onRequestRestore={presentation.kind === 'squad-invite' && !msg.mine
      ? () => void requestRestore(presentation.payload.groupId)
      : undefined}
    onMessageInviter={openInviter}
  />
{:else if presentation.kind === 'wallet-peer-info-request'}
  {@const infoGroup = peerInfoGroup(threadMessages, msg.mine ? 'out' : 'in', {
    muted: !msg.mine && $walletPeerInfoMutedNpubs.includes(npub),
    acceptedMessageIds: $acceptedWalletPeerInfoRequestMessageIds,
    declinedMessageIds: $declinedWalletPeerInfoRequestMessageIds,
  })}
  {#if infoGroup && msg.id === infoGroup.anchorId}
    {@const wpeerName = getInviterDisplay(msg, npub, $profiles, shownChain).inviterName}
    <WalletPeerExchangeCard
      variant={msg.mine ? 'request-out' : 'request-in'}
      peerName={wpeerName}
      status={infoGroup.status}
      count={infoGroup.count}
      sentAt={infoGroup.sentAt}
      remindLastAt={infoGroup.status === 'pending' && msg.mine
        ? peerInfoRemindLastAt(threadMessages, infoGroup)
        : null}
      accepting={acceptingWalletPeerInfoRequestId === msg.id}
      onAccept={msg.mine ? undefined : () => onAcceptWalletPeerInfoRequest(msg, presentation.payload)}
      onDecline={msg.mine ? undefined : () => onDeclineWalletPeerInfoRequest(msg, presentation.payload)}
      onCancel={msg.mine ? () => onCancelWalletPeerInfoRequest(infoGroup.newestRequestId) : undefined}
      onRemind={msg.mine ? () => onRemindWalletPeerInfoRequest(infoGroup.newestRequestId) : undefined}
      onMute={msg.mine ? undefined : () => muteWalletPeerInfo(npub)}
    />
  {/if}
{:else if presentation.kind === 'wallet-peer-info-grant'}
  {#if shouldShowWalletPeerGrantCard({
    mine: !!msg.mine,
    requestId: presentation.payload.request_id,
    myNpub: $currentUser?.npub,
    messages: threadMessages,
  })}
    {@const wpeerGrantName = getInviterDisplay(msg, npub, $profiles, shownChain).inviterName}
    <WalletPeerExchangeCard variant="grant-in" peerName={wpeerGrantName} />
  {/if}
{:else if presentation.kind === 'wallet-peer-info-decline'}
  <!-- Decline is recorded on the request card; no extra decline card. -->
{:else if presentation.kind === 'wallet-tx-request'}
  {@const walletFulfilled = fulfilledWalletRequestIds.has(presentation.payload.request_id)}
  {@const walletCancelled = isPaymentRequestCancelled(threadMessages, presentation.payload.request_id)}
  {@const walletReqStatus = msg.pending && msg.mine
    ? 'sending'
    : walletFulfilled
      ? 'fulfilled'
      : walletCancelled
        ? 'cancelled'
        : $declinedWalletTxRequestMessageIds.includes(msg.id)
          ? 'declined'
          : 'pending'}
  <WalletTxRequestCard
    payload={presentation.payload}
    isMine={msg.mine}
    peerDisplayName={getInviterDisplay(msg, npub, $profiles, shownChain).inviterName}
    status={walletReqStatus}
    accepting={false}
    onAccept={() => {
      declinedWalletTxRequestMessageIds.update((ids) => ids.filter((id) => id !== msg.id));
      walletSendPrefillFromRequest.set({
        targetNpub: npub,
        network: presentation.payload.network,
        asset: presentation.payload.asset,
        amount: presentation.payload.amount,
        requestId: presentation.payload.request_id,
        requestMessageId: msg.id,
        toEvmAddress: presentation.payload.from_evm_address,
      });
      walletSidebarOpen.set(true);
    }}
    onDecline={() => {
      declinedWalletTxRequestMessageIds.update((ids) =>
        ids.includes(msg.id) ? ids : [...ids, msg.id]
      );
      if (!msg.mine) {
        showToast($t('wallet.paymentRequestDeclinedToast'));
      }
    }}
    onCancel={msg.mine ? () => onCancelWalletTxRequest(presentation.payload.request_id) : undefined}
  />
{:else if presentation.kind === 'wallet-tx-announcement'}
  <WalletTxAnnouncementCard
    payload={presentation.payload}
    peerDisplayName={contactDisplayName}
    viewerIsSender={$currentUser?.npub === presentation.payload.from_npub}
    pending={isWalletTxAnnouncementOnChainPending(presentation.payload, msg)}
    failed={!!msg.failed}
  />
{:else if presentation.kind === 'join-inbox-response'}
  <div class="dm-thread-announcement" role="status">
    {#if presentation.payload.status === 'accepted'}
      {$t('messaging.dm.thread.joinRequestAccepted', { values: { squadName: presentation.payload.squadName } })}
    {:else}
      {$t('messaging.dm.thread.joinRequestRejected', { values: { squadName: presentation.payload.squadName } })}
    {/if}
  </div>
{:else if presentation.kind === 'plain'}
  <Message
    {...buildPlainMessageProps(msg, npub, $profiles, $currentUser?.npub, $stripTrackingMarkersEnabled, $t, shownChain)}
    reactions={msg.reactions}
    attachments={msg.attachments}
    previewMetadata={msg.preview_metadata}
    profiles={$profiles}
    currentUserNpub={$currentUser?.npub}
    chatId={npub}
    edited={msg.edited}
    editHistory={msg.edit_history}
    editableUntil={editableUntil(msg)}
    {editRequest}
    onEdit={(_id, body) => submitMessageEdit(npub, msg, body)}
    {onReact}
    {onCopy}
    {onReply}
    {compact}
  />
{/if}

<style>
  .dm-thread-announcement {
    max-width: 36rem;
    margin: 12px auto;
    padding: 8px 14px;
    font-size: 0.8125rem;
    line-height: 1.35;
    text-align: center;
    color: var(--text-secondary);
    background: var(--bg-hover);
    border-radius: 8px;
    border: 1px solid var(--bg-elevated);
  }
</style>
