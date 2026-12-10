<script lang="ts">
  import MessageShortcutComposer from './MessageShortcutComposer.svelte';
  import type { MessageEditRequest } from '../../lib/messaging/message-edit';
  import type { Mention } from '../../lib/messaging/mentions';
  import { resolveDmMessagePresentation } from '../../lib/dm/resolve-dm-message-presentation';
  import DmMessageRouter from './DmMessageRouter.svelte';
  import { getProfileAvatarSrc } from '../../lib/utils/profile';
  import { resolveShownName } from '../../lib/username/shown-name';
  import VerifiedName from '../profile/VerifiedName.svelte';
  import {
    parseWalletPeerInfoGrant,
    getFulfilledWalletRequestIdsFromMessages,
    type WalletPeerInfoRequestPayload,
  } from '../../lib/wallet/dm-messages';
  import {
    dmPeerEvmWritesFromMessages,
    formatReciprocalWalletPeerGrant,
    shouldSendReciprocalWalletPeerGrant,
  } from '../../lib/wallet/wallet-peer-exchange';
  import { setDmPeerEvmAddress } from '../../lib/api/wallet-peers';
  import { getEvmAddress } from '../../lib/api/auth';
  import { getActiveEvmSignerAddress } from '../../lib/wallet/evm-accounts';
  import { notifyUserAction } from '../../lib/utils/desktop-notify';
  import { countMessagesAfter, isScrollAtBottom } from '../../lib/dm/dm-unread';
  import { shouldStackWithPrevious } from '../../lib/dm/message-stack';
  import { dmThreadScrolledToBottom } from '../../stores/app';
  import { stripTrackingMarkersEnabled } from '../../stores/strip-tracking-markers';
  import { replyTargetExcerpt } from '../../lib/messaging/reply-quote';
  import { toggleDmBlock } from '../../lib/api/nostr';
  import { profiles } from '../../stores/profiles';
  import { peerUsernameClaims } from '../../stores/peer-username';
  import { usernameState } from '../../stores/username';
  import {
    activeDmTab,
    lastOpenedDmByTab,
    pinnedDmNpubs,
    pinnedList,
    blockedDmNpubs,
    dmChatsByNpub,
    deletingDmNpubs,
    dmSendError,
    typingByChat,
    dmWalletPeerExchangeTick,
    type DmMessage,
    dmWalletSidebarVisible,
    toggleWalletSidebar,
    type DmTab,
    appendDmThreadAnnouncement,
    reciprocatedWalletPeerInfoRequestIds,
  } from '../../stores/app';
  import Pin from '@lucide/svelte/icons/pin';
  import PinOff from '@lucide/svelte/icons/pin-off';
  import {
    DM_PIN_CAP,
    dmSyncStatusEffective,
    pinDmNpub,
    unpinDmNpub,
  } from '../../stores/dm';
  import { expandDmSidebarSection } from '../../lib/dm/dm-sidebar-sections';
  import SyncStatusIndicator from './SyncStatusIndicator.svelte';
  import NotificationLevelMenu from '../ui/NotificationLevelMenu.svelte';
  import Modal from '../ui/Modal.svelte';
  import NotificationLevelIndicator from '../ui/NotificationLevelIndicator.svelte';
  import { currentUser } from '../../stores/auth-session';
  import { showToast } from '../../stores/toast';
  import { get } from 'svelte/store';
  import { t } from 'svelte-i18n';

  const tFn = get(t);

  interface Props {
    npub: string;
    messages?: DmMessage[];
    canLoadOlder?: boolean;
    loadingOlder?: boolean;
    onLoadOlder?: () => void;
    onSend?: (content: string, repliedTo?: string) => void | boolean | Promise<boolean>;
    onSendFile?: (
      bytes: ArrayBuffer,
      fileName: string,
      repliedTo: string,
      useCompression: boolean,
      content: string,
      mentions?: Mention[],
    ) => Promise<void>;
    onSendGif?: (
      url: string,
      slug: string,
      repliedTo: string,
      content: string,
      mentions?: Mention[],
    ) => Promise<void>;
    onTyping?: () => void;
    onAcceptSquadInvite?: (msg: DmMessage, groupId: string) => void;
    onAcceptChannelInSquad?: (
      msg: DmMessage,
      payload: { channelGroupId: string; announcementsGroupId: string; channelName: string }
    ) => void;
    onDeclineSquad?: (msg: DmMessage) => void;
    onDeclineChannelInSquad?: (msg: DmMessage) => void;
    acceptingSquadInviteId?: string | null;
    acceptingChannelInSquadId?: string | null;
    showOptionsMenu?: boolean;
    showPinOption?: boolean;
    onSaveNickname?: (value: string) => Promise<void>;
    onDeleteChat?: () => void;
    showWalletButton?: boolean;
    onAcceptWalletPeerInfoRequest?: (
      msg: DmMessage,
      payload: WalletPeerInfoRequestPayload
    ) => void | Promise<void>;
    onDeclineWalletPeerInfoRequest?: (
      msg: DmMessage,
      payload: WalletPeerInfoRequestPayload
    ) => void | Promise<void>;
    acceptingWalletPeerInfoRequestId?: string | null;
    onOpenInviterChat?: (inviterNpub: string) => void;
    /** Called when the user scrolls to the bottom — marks messages read up to `messageId`. */
    onMarkReadUpTo?: (messageId: string) => void;
  }

  let {
    npub,
    messages = [],
    canLoadOlder = false,
    loadingOlder = false,
    onLoadOlder = () => {},
    onSend = () => {},
    onSendFile,
    onSendGif,
    onTyping = () => {},
    onAcceptSquadInvite = () => {},
    onAcceptChannelInSquad = () => {},
    onDeclineSquad = () => {},
    onDeclineChannelInSquad = () => {},
    acceptingSquadInviteId = null,
    acceptingChannelInSquadId = null,
    showOptionsMenu = true,
    showPinOption = true,
    onSaveNickname = async () => {},
    onDeleteChat,
    showWalletButton = false,
    onAcceptWalletPeerInfoRequest = () => {},
    onDeclineWalletPeerInfoRequest = () => {},
    acceptingWalletPeerInfoRequestId = null,
    onOpenInviterChat,
    onMarkReadUpTo = () => {},
  }: Props = $props();

  let editRequest: MessageEditRequest | null = $state(null);
  let replyToMessageId: string | null = $state(null);
  let replyPreview = $derived.by(() => {
    if (!replyToMessageId) return undefined;
    const msg = messages.find((m) => m.id === replyToMessageId);
    if (!msg) return undefined;
    return replyTargetExcerpt(
      msg.content,
      Boolean(msg.attachments && msg.attachments.length > 0),
      $stripTrackingMarkersEnabled,
      {
        attachment: $t('messaging.message.attachment'),
        fallback: $t('messaging.message.messageFallback'),
      },
    );
  });
  let chatDeleting = $derived($deletingDmNpubs.has(npub));

  function onReply(messageId: string) {
    const msg = messages.find((m) => m.id === messageId);
    if (!msg) return;
    replyToMessageId = messageId;
  }

  function cancelReply() {
    replyToMessageId = null;
  }

  async function handleSend(content: string, repliedTo?: string) {
    const result = await Promise.resolve(onSend(content, repliedTo ?? ''));
    if (result !== false) {
      cancelReply();
    }
    return result;
  }

  async function handleSendFile(
    bytes: ArrayBuffer,
    fileName: string,
    repliedTo: string,
    useCompression: boolean,
    content: string,
    mentions?: Mention[],
  ): Promise<void> {
    if (!onSendFile) return;
    await onSendFile(bytes, fileName, repliedTo, useCompression, content, mentions);
    cancelReply();
  }

  async function handleSendGif(
    url: string,
    slug: string,
    repliedTo: string,
    content: string,
    mentions?: Mention[],
  ): Promise<void> {
    if (!onSendGif) return;
    await onSendGif(url, slug, repliedTo, content, mentions);
    cancelReply();
  }

  // Reply state resets whenever the open conversation changes.
  let prevNpubForReply: string | null = null;
  $effect(() => {
    if (npub !== prevNpubForReply) {
      prevNpubForReply = npub;
      cancelReply();
    }
  });

  function lastReadableMessageId(): string | null {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]!;
      if (m.is_local_announcement) continue;
      return m.id;
    }
    return null;
  }

  let dmMessagesContainer: HTMLDivElement | null = $state(null);
  let lastReportedReadId = '';
  /** Reader intent: true while the scroller sits at the newest message. */
  let pinnedToBottom = $state(true);
  /** Messages that arrived below the viewport while the reader was scrolled up. */
  let unseenBelow = $state(0);
  /** Newest message the reader has actually been shown. */
  let seenTailMessageId: string | null = null;
  let lastTailMessageId: string | null = null;
  let threadAnchored = false;
  let scrollPrevNpub: string | null = null;

  $effect(() => {
    if (npub === scrollPrevNpub) return;
    scrollPrevNpub = npub;
    lastReportedReadId = '';
    pinnedToBottom = true;
    unseenBelow = 0;
    seenTailMessageId = null;
    lastTailMessageId = null;
    threadAnchored = false;
    dmThreadScrolledToBottom.set(false);
  });

  function tailMessageId(): string | null {
    return messages.length ? messages[messages.length - 1]!.id : null;
  }

  function scrollToLatest() {
    const container = dmMessagesContainer;
    if (!container) return;
    container.scrollTop = container.scrollHeight;
    pinnedToBottom = true;
    unseenBelow = 0;
    seenTailMessageId = tailMessageId();
    notifyIfAtBottom();
    // Message bodies that finish laying out after this flush (wrapped text,
    // cards, embeds) would otherwise leave the newest one just below the fold.
    requestAnimationFrame(() => {
      const el = dmMessagesContainer;
      if (!el || !pinnedToBottom) return;
      el.scrollTop = el.scrollHeight;
      notifyIfAtBottom();
    });
  }

  function notifyIfAtBottom() {
    if (!dmMessagesContainer) {
      dmThreadScrolledToBottom.set(false);
      return;
    }
    const atBottom = isScrollAtBottom(dmMessagesContainer);
    dmThreadScrolledToBottom.set(atBottom);
    if (!atBottom) return;
    const lastId = lastReadableMessageId();
    if (lastId && lastId !== lastReportedReadId) {
      lastReportedReadId = lastId;
      onMarkReadUpTo(lastId);
    }
  }
  function handleMessagesScroll() {
    const container = dmMessagesContainer;
    if (container) {
      pinnedToBottom = isScrollAtBottom(container);
      if (pinnedToBottom) {
        unseenBelow = 0;
        seenTailMessageId = tailMessageId();
      }
    }
    notifyIfAtBottom();
  }
  /** Media that finishes layout after a pinned scroll would push the tail off-screen. */
  function handleMessagesLoad() {
    if (pinnedToBottom) scrollToLatest();
  }

  let appliedPeerEvmWriteIds = new Set<string>();
  let appliedWalletGrantsForNpub: string | null = null;
  let reciprocalGrantInFlight = new Set<string>();

  $effect(() => {
    if (npub !== appliedWalletGrantsForNpub) {
      appliedWalletGrantsForNpub = npub;
      appliedPeerEvmWriteIds = new Set();
      reciprocalGrantInFlight = new Set();
    }
  });

  $effect(() => {
    const uid = $currentUser?.npub;
    const peerNpub = npub;
    if (!uid || !peerNpub) return;
    const writes = dmPeerEvmWritesFromMessages({
      messages,
      peerNpub,
      myNpub: uid,
    });
    const pendingWrites = writes.filter((w) => !appliedPeerEvmWriteIds.has(w.id));
    for (const w of pendingWrites) appliedPeerEvmWriteIds.add(w.id);
    if (pendingWrites.length > 0) {
      const forPeer = peerNpub;
      void (async () => {
        for (const w of pendingWrites) {
          try {
            await setDmPeerEvmAddress(forPeer, w.address, w.atMs);
            if (npub !== forPeer) return;
            dmWalletPeerExchangeTick.update((t: number) => t + 1);
          } catch {
            appliedPeerEvmWriteIds.delete(w.id);
          }
        }
      })();
    }

    for (const msg of messages) {
      if (msg.mine) continue;
      const g = parseWalletPeerInfoGrant(msg.content ?? '');
      if (!g || g.grantor_npub !== peerNpub) continue;

      if (reciprocalGrantInFlight.has(g.request_id)) continue;
      if (
        !shouldSendReciprocalWalletPeerGrant({
          grant: g,
          peerNpub,
          myNpub: uid,
          messages,
          alreadyReciprocatedRequestIds: get(reciprocatedWalletPeerInfoRequestIds),
        })
      ) {
        continue;
      }
      reciprocalGrantInFlight.add(g.request_id);
      void (async () => {
        try {
          const myAddr =
            (await getActiveEvmSignerAddress())?.trim() || (await getEvmAddress())?.trim() || '';
          if (npub !== peerNpub || get(currentUser)?.npub !== uid) {
            reciprocalGrantInFlight.delete(g.request_id);
            return;
          }
          if (!myAddr) {
            reciprocalGrantInFlight.delete(g.request_id);
            showToast(tFn('messaging.dm.wallet.addWalletForPayout'));
            return;
          }
          if (
            !shouldSendReciprocalWalletPeerGrant({
              grant: g,
              peerNpub,
              myNpub: uid,
              messages,
              alreadyReciprocatedRequestIds: get(reciprocatedWalletPeerInfoRequestIds),
            })
          ) {
            reciprocalGrantInFlight.delete(g.request_id);
            return;
          }
          const grantJson = formatReciprocalWalletPeerGrant({
            requestId: g.request_id,
            myNpub: uid,
            myEvmAddress: myAddr,
          });
          const sendResult = await Promise.resolve(onSend(grantJson));
          if (npub !== peerNpub || get(currentUser)?.npub !== uid) {
            reciprocalGrantInFlight.delete(g.request_id);
            return;
          }
          if (sendResult === false) {
            reciprocalGrantInFlight.delete(g.request_id);
            showToast(tFn('messaging.dm.wallet.shareAddressError'));
            return;
          }
          reciprocatedWalletPeerInfoRequestIds.update((ids) =>
            ids.includes(g.request_id) ? ids : [...ids, g.request_id]
          );
          dmWalletPeerExchangeTick.update((t: number) => t + 1);
          showToast(tFn('messaging.dm.wallet.addressExchanged'));
        } catch {
          reciprocalGrantInFlight.delete(g.request_id);
        }
      })();
    }
  });

  function truncateNpub(n: string): string {
    if (n.length <= 16) return n;
    return n.slice(0, 8) + '…' + n.slice(-4);
  }

  // $effect runs after the DOM already holds the new message list, so scroll
  // writes here land on final geometry. Pinning comes from the reader's last
  // scroll position, never from the post-append gap: a tall incoming message
  // grows that gap and would otherwise read as "the reader scrolled away".
  $effect(() => {
    const container = dmMessagesContainer;
    const tail = messages.length ? messages[messages.length - 1]! : null;
    if (!container) return;
    if (!tail) {
      unseenBelow = 0;
      seenTailMessageId = null;
      lastTailMessageId = null;
      dmThreadScrolledToBottom.set(false);
      return;
    }
    const tailChanged = tail.id !== lastTailMessageId;
    lastTailMessageId = tail.id;
    const firstPaint = !threadAnchored;
    threadAnchored = true;
    // Own sends always win: the reader asked for that message to be on screen.
    if (firstPaint || pinnedToBottom || (tailChanged && tail.mine === true)) {
      scrollToLatest();
      return;
    }
    if (tailChanged) unseenBelow = countMessagesAfter(messages, seenTailMessageId);
    notifyIfAtBottom();
  });

  let contactProfile = $derived(npub ? $profiles[npub] : null);
  let peerBlockedByMe = $derived(contactProfile?.blocked === true);
  let contactAvatarSrc = $derived(getProfileAvatarSrc(contactProfile));
  let contactDisplayName = $derived(
    npub
      ? resolveShownName({
          npub,
          profile: contactProfile,
          chain: {
            selfNpub: $currentUser?.npub,
            usernameState: $usernameState,
            peerClaims: $peerUsernameClaims,
          },
        }).name
      : $t('messaging.message.replyUnknown'),
  );

  let menuOpen = $state(false);
  let deleteConfirmOpen = $state(false);
  let showNicknameEdit = $state(false);
  let nicknameEditValue = $state('');
  let nicknameSaving = $state(false);
  let nicknameError: string | null = $state(null);

  /** `request_id`s tied by a `wallet_tx_announcement` in this thread (on-chain completion). */
  let fulfilledWalletRequestIds = $derived(getFulfilledWalletRequestIdsFromMessages(messages));

  function openNicknameEdit() {
    menuOpen = false;
    nicknameEditValue = contactProfile?.nickname ?? '';
    nicknameError = null;
    showNicknameEdit = true;
  }

  let isPinned = $derived($pinnedDmNpubs.has(npub));
  let pinMenuVisible = $derived(
    showPinOption &&
      !!$dmChatsByNpub[npub]?.hasFromMe &&
      !!$dmChatsByNpub[npub]?.hasFromThem &&
      !$blockedDmNpubs.has(npub)
  );
  let pinDisabledAtCap = $derived(pinMenuVisible && !isPinned && $pinnedList.length >= DM_PIN_CAP);

  function pinDm() {
    const result = pinDmNpub(npub);
    if (!result.ok) {
      menuOpen = false;
      return;
    }
    lastOpenedDmByTab.update((byTab: Record<DmTab, string | null>) => ({ ...byTab, friends: npub }));
    activeDmTab.set('friends');
    expandDmSidebarSection('pinned');
    menuOpen = false;
  }

  async function toggleBlockUser() {
    menuOpen = false;
    const peerLabel = contactDisplayName;
    try {
      const nowBlocked = await toggleDmBlock(npub);
      if (nowBlocked) {
        appendDmThreadAnnouncement(
          npub,
          tFn('messaging.dm.thread.blockedAnnouncement', { values: { peerLabel } })
        );
        showToast(tFn('messaging.dm.thread.blockToast'));
        notifyUserAction(tFn('messaging.dm.thread.blockedNotifyTitle'), tFn('messaging.dm.thread.blockedNotifyBody', { values: { peerLabel } }));
      } else {
        appendDmThreadAnnouncement(npub, tFn('messaging.dm.thread.unblockedAnnouncement', { values: { peerLabel } }));
        showToast(tFn('messaging.dm.thread.unblockToast'));
        notifyUserAction(tFn('messaging.dm.thread.unblockedNotifyTitle'), tFn('messaging.dm.thread.unblockedNotifyBody', { values: { peerLabel } }));
      }
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : tFn('messaging.dm.thread.blockError'));
    }
  }

  function unpinDm() {
    unpinDmNpub(npub);
    menuOpen = false;
  }

  function cancelNicknameEdit() {
    showNicknameEdit = false;
    nicknameError = null;
  }

  async function saveNickname() {
    if (nicknameSaving) return;
    nicknameError = null;
    nicknameSaving = true;
    try {
      await onSaveNickname(nicknameEditValue.trim());
      showNicknameEdit = false;
    } catch (e: unknown) {
      nicknameError = e instanceof Error ? e.message : tFn('messaging.dm.thread.nicknameError');
    } finally {
      nicknameSaving = false;
    }
  }
</script>

<svelte:window
  onclick={(e) => {
    const t = e.target as HTMLElement | null;
    if (menuOpen && t && !t.closest('.dm-thread-header-actions')) menuOpen = false;
  }}
/>

<div class="dm-thread">
  <div class="dm-thread-header">
    <div class="dm-thread-header-avatar">
      {#if contactAvatarSrc}
        <img src={contactAvatarSrc} alt="" class="dm-thread-header-avatar-img" />
      {:else}
        <span class="dm-thread-header-avatar-placeholder">{contactDisplayName.charAt(0).toUpperCase()}</span>
      {/if}
    </div>
    <div class="dm-thread-header-info">
      {#if showNicknameEdit}
        <div class="dm-thread-nickname-edit">
          <input
            type="text"
            class="dm-thread-nickname-input"
            placeholder={$t('messaging.dm.thread.nicknamePlaceholder')}
            bind:value={nicknameEditValue}
            onkeydown={(e) => e.key === 'Escape' && cancelNicknameEdit()}
          />
          <button type="button" class="dm-thread-nickname-btn dm-thread-nickname-save" onclick={saveNickname} disabled={nicknameSaving}>
            {nicknameSaving ? $t('messaging.dm.thread.savingNickname') : $t('messaging.dm.thread.saveNickname')}
          </button>
          <button type="button" class="dm-thread-nickname-btn dm-thread-nickname-cancel" onclick={cancelNicknameEdit} disabled={nicknameSaving}>
            {$t('messaging.dm.thread.cancel')}
          </button>
        </div>
        {#if nicknameError}
          <p class="dm-thread-nickname-error" role="alert">{nicknameError}</p>
        {/if}
      {:else}
        <div class="dm-thread-header-title-row">
          <div class="dm-thread-title-left">
            <h3 class="dm-thread-title">
              {#if npub}
                <VerifiedName {npub} />
              {:else}
                {contactDisplayName}
              {/if}
            </h3>
            {#if isPinned}
              <span class="dm-thread-pin-mark" aria-label={$t('messaging.dm.thread.pinnedAria')}>
                <Pin size={14} aria-hidden="true" />
              </span>
            {/if}
            <SyncStatusIndicator status={$dmSyncStatusEffective} />
            {#if showOptionsMenu}
              <NotificationLevelIndicator chatId={npub} onOpen={() => (menuOpen = true)} />
              <div class="dm-thread-header-actions">
                <button
                  type="button"
                  class="dm-thread-dropdown-trigger"
                  title={$t('messaging.dm.thread.optionsTitle')}
                  onclick={() => (menuOpen = !menuOpen)}
                  aria-haspopup="true"
                  aria-expanded={menuOpen}
                >
                  <span class="dm-thread-chevron" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" focusable="false">
                      <path d="M6 9L12 15L18 9" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                  </span>
                </button>
                {#if menuOpen}
                  <div class="dm-thread-dropdown" role="menu">
                    <button type="button" class="dm-thread-dropdown-item" role="menuitem" onclick={openNicknameEdit}>
                      {$t('messaging.dm.thread.setNickname')}
                    </button>
                    <button type="button" class="dm-thread-dropdown-item" role="menuitem" onclick={toggleBlockUser}>
                      {$profiles[npub]?.blocked ? $t('messaging.dm.thread.unblockUser') : $t('messaging.dm.thread.blockUser')}
                    </button>
                    {#if pinMenuVisible}
                      {#if isPinned}
                        <button type="button" class="dm-thread-dropdown-item" role="menuitem" onclick={unpinDm}>
                          <PinOff size={14} aria-hidden="true" />
                          {$t('messaging.dm.thread.unpinDm')}
                        </button>
                      {:else}
                        <button
                          type="button"
                          class="dm-thread-dropdown-item"
                          role="menuitem"
                          disabled={pinDisabledAtCap}
                          title={pinDisabledAtCap ? $t('messaging.dm.thread.pinAtCap') : undefined}
                          onclick={pinDm}
                        >
                          <Pin size={14} aria-hidden="true" />
                          {pinDisabledAtCap ? $t('messaging.dm.thread.pinAtCap') : $t('messaging.dm.thread.pinDm')}
                        </button>
                      {/if}
                    {/if}
                    <NotificationLevelMenu chatId={npub} onSelect={() => (menuOpen = false)} />
                    {#if onDeleteChat}
                      <button
                        type="button"
                        class="dm-thread-dropdown-item dm-thread-dropdown-item-danger"
                        role="menuitem"
                        disabled={chatDeleting}
                        onclick={() => {
                          if (chatDeleting) return;
                          menuOpen = false;
                          deleteConfirmOpen = true;
                        }}
                      >
                        {$t('messaging.dm.thread.deleteChat')}
                      </button>
                    {/if}
                  </div>
                {/if}
              </div>
            {/if}
          </div>
          {#if showWalletButton}
            <button
              type="button"
              class="dm-thread-wallet-btn"
              title={$dmWalletSidebarVisible ? $t('messaging.dm.thread.closeWallet') : $t('messaging.dm.thread.openWallet')}
              aria-label={$dmWalletSidebarVisible ? $t('messaging.dm.thread.closeWalletSidebar') : $t('messaging.dm.thread.openWalletSidebar')}
              aria-expanded={$dmWalletSidebarVisible}
              aria-controls="wallet-bar"
              data-dm-wallet-toggle
              onclick={() => toggleWalletSidebar()}
            >
              <span class="dm-thread-wallet-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
                  xmlns="http://www.w3.org/2000/svg" focusable="false">
                  <!-- Wallet base -->
                  <rect x="3" y="7" width="18" height="10" rx="3"
                    stroke="currentColor" stroke-width="2" />
                  <!-- Slot -->
                  <path d="M6 10H14" stroke="currentColor" stroke-width="2"
                    stroke-linecap="round" />
                  <!-- Coin on top -->
                  <circle cx="10" cy="5" r="2.5"
                    stroke="currentColor" stroke-width="2"
                    fill="currentColor" opacity="0.15" />
                </svg>
              </span>
            </button>
          {/if}
        </div>
        <div class="dm-thread-npub-row">
          <span class="dm-thread-npub">{truncateNpub(npub)}</span>
          <button
            type="button"
            class="dm-thread-copy-btn"
            title={$t('messaging.dm.thread.copyNpub')}
            onclick={() => navigator.clipboard?.writeText(npub)}
          >
            <span class="dm-thread-copy-icon" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" focusable="false">
                <rect x="9" y="9" width="11" height="11" rx="2" stroke="currentColor" stroke-width="2"/>
                <rect x="4" y="4" width="11" height="11" rx="2" stroke="currentColor" stroke-width="2" opacity="0.6"/>
              </svg>
            </span>
          </button>
        </div>
      {/if}
    </div>
  </div>
  <div class="dm-thread-messages-wrap">
    <div
      class="dm-thread-messages"
      bind:this={dmMessagesContainer}
      onscroll={handleMessagesScroll}
      onloadcapture={handleMessagesLoad}
    >
      {#if chatDeleting}
        <div class="dm-thread-deleting" role="status" aria-live="polite" aria-busy="true">
          <span class="dm-thread-deleting-spinner" aria-hidden="true"></span>
          <span>{$t('messaging.dm.thread.deleting')}</span>
        </div>
      {/if}
      {#if canLoadOlder}
        <div class="dm-thread-load-older">
          <button type="button" class="load-older-btn" onclick={onLoadOlder} disabled={loadingOlder}>
            {loadingOlder ? $t('messaging.dm.thread.loading') : $t('messaging.dm.thread.loadOlder')}
          </button>
        </div>
      {/if}
      {#if messages.length > 0}
        {#each messages as msg, i (`${npub}:${msg.id}`)}
          <DmMessageRouter
            {msg}
            editRequest={editRequest?.scope === npub && editRequest.messageId === msg.id ? editRequest : null}
            {npub}
            {contactDisplayName}
            threadMessages={messages}
            {fulfilledWalletRequestIds}
            {acceptingSquadInviteId}
            {acceptingChannelInSquadId}
            {acceptingWalletPeerInfoRequestId}
            {onAcceptSquadInvite}
            {onAcceptChannelInSquad}
            {onDeclineSquad}
            {onDeclineChannelInSquad}
            {onAcceptWalletPeerInfoRequest}
            {onDeclineWalletPeerInfoRequest}
            {onOpenInviterChat}
            compact={shouldStackWithPrevious(messages[i - 1], msg)}
            {onReply}
          />
        {/each}
      {:else}
        <p class="dm-thread-placeholder">{$t('messaging.dm.thread.noMessages')}</p>
      {/if}
    </div>
    {#if !pinnedToBottom && messages.length > 0}
      <button
        type="button"
        class="dm-thread-jump"
        class:dm-thread-jump--unseen={unseenBelow > 0}
        onclick={scrollToLatest}
      >
        {unseenBelow > 0
          ? $t('messaging.dm.thread.newMessages', { values: { count: unseenBelow } })
          : $t('messaging.dm.thread.jumpToLatest')}
        <span class="dm-thread-jump-icon" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" focusable="false">
            <path d="M6 9L12 15L18 9" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </span>
      </button>
    {/if}
  </div>
  {#if ($typingByChat[npub]?.length ?? 0) > 0}
    <p class="dm-thread-typing" role="status">{$t('messaging.dm.thread.typing')}</p>
  {/if}
  {#if $dmSendError}
    <p class="dm-thread-error" role="alert">{$dmSendError}</p>
  {/if}
  <MessageShortcutComposer
    messages={messages.filter((msg) => resolveDmMessagePresentation(msg).kind === 'plain')}
    scope={npub}
    bind:editRequest
    channelName={truncateNpub(npub)}
    placeholderOverride={peerBlockedByMe ? $t('messaging.dm.thread.blockedPlaceholder', { values: { npub: truncateNpub(npub) } }) : undefined}
    disabled={peerBlockedByMe || chatDeleting}
    onSend={handleSend}
    onSendFile={handleSendFile}
    onSendGif={handleSendGif}
    onTyping={onTyping}
    repliedTo={replyToMessageId ?? undefined}
    repliedToPreview={replyPreview}
    onCancelReply={cancelReply}
  />
</div>

{#if deleteConfirmOpen}
  <Modal
    titleId="dm-delete-chat-title"
    descriptionId="dm-delete-chat-description"
    onClose={() => (deleteConfirmOpen = false)}
  >
    <h2 id="dm-delete-chat-title">{$t('messaging.dm.thread.deleteConfirmTitle')}</h2>
    <p id="dm-delete-chat-description" class="dm-delete-confirm-message">
      {$t('messaging.dm.thread.deleteConfirmBody')}
    </p>
    <div class="dm-delete-confirm-actions">
      <button
        type="button"
        class="dm-delete-confirm-cancel"
        onclick={() => (deleteConfirmOpen = false)}
      >
        {$t('messaging.dm.thread.cancel')}
      </button>
      <button
        type="button"
        class="dm-delete-confirm-delete"
        onclick={() => {
          deleteConfirmOpen = false;
          onDeleteChat?.();
        }}
      >
        {$t('messaging.dm.thread.deleteConfirmAction')}
      </button>
    </div>
  </Modal>
{/if}

<style>
  .dm-thread {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    min-width: 0;
    background-color: var(--border-subtle);
  }

  .dm-thread-header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 16px 24px;
    border-bottom: 1px solid var(--bg-elevated);
  }

  .dm-thread-header-avatar {
    flex-shrink: 0;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    overflow: hidden;
    background-color: var(--bg-hover);
  }

  .dm-thread-header-avatar-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .dm-thread-header-avatar-placeholder {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--on-brand);
    font-weight: 600;
    font-size: 1.125rem;
    background-color: var(--brand);
  }

  .dm-thread-header-info {
    min-width: 0;
    flex: 1;
  }

  .dm-thread-title {
    font-size: 1rem;
    font-weight: 600;
    color: var(--text-primary);
    margin: 0 0 2px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dm-thread-header-title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .dm-thread-title-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .dm-thread-header-actions {
    position: relative;
    flex-shrink: 0;
  }

  .dm-thread-wallet-btn {
    padding: 4px 6px;
    background: transparent;
    border: 1px solid var(--border);
    border-radius: 4px;
    cursor: pointer;
    outline: none;
    color: var(--text-muted);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .dm-thread-wallet-btn:hover {
    color: var(--text-primary);
    border-color: var(--brand);
  }

  .dm-thread-wallet-icon {
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .dm-thread-npub-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .dm-thread-npub {
    font-size: 0.8125rem;
    color: var(--text-secondary);
  }

  .dm-thread-copy-btn {
    padding: 2px;
    border: none;
    background: transparent;
    border-radius: 4px;
    color: var(--text-muted);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .dm-thread-copy-btn:hover {
    background: var(--bg-hover);
    color: var(--text-secondary);
  }

  .dm-thread-copy-icon {
    display: block;
  }

  .dm-thread-dropdown-trigger {
    padding: 4px 6px;
    background: transparent;
    border: 1px solid var(--border);
    border-radius: 4px;
    cursor: pointer;
    outline: none;
    color: var(--text-muted);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .dm-thread-dropdown-trigger:hover {
    color: var(--text-primary);
    border-color: var(--brand);
  }

  .dm-thread-chevron {
    display: flex;
    align-items: center;
    justify-content: center;
    color: inherit;
  }

  .dm-thread-chevron svg {
    width: 16px;
    height: 16px;
    display: block;
  }

  .dm-thread-dropdown {
    position: absolute;
    top: 100%;
    right: 0;
    margin-top: 4px;
    min-width: 140px;
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-radius: 6px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
    z-index: 50;
    padding: 4px 0;
  }

  .dm-thread-pin-mark {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    color: var(--text-muted);
  }

  .dm-thread-dropdown-item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 8px 12px;
    border: none;
    background: none;
    color: var(--text-secondary);
    font-size: 0.875rem;
    text-align: left;
    cursor: pointer;
  }

  .dm-thread-dropdown-item:hover {
    background: var(--bg-hover);
  }

  .dm-thread-dropdown-item:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .dm-thread-dropdown-item-danger {
    color: var(--danger);
  }

  .dm-thread-dropdown-item-danger:hover:not(:disabled) {
    background: rgba(237, 66, 69, 0.15);
    color: var(--danger);
  }

  .dm-thread-nickname-edit {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .dm-thread-nickname-input {
    flex: 1;
    min-width: 120px;
    padding: 6px 10px;
    font-size: 0.9375rem;
    color: var(--text-primary);
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-radius: 4px;
    outline: none;
  }

  .dm-thread-nickname-input:focus {
    border-color: var(--brand);
  }

  .dm-thread-nickname-btn {
    padding: 6px 12px;
    font-size: 0.8125rem;
    border-radius: 4px;
    cursor: pointer;
    outline: none;
    border: none;
  }

  .dm-thread-nickname-save {
    background: var(--brand);
    color: var(--on-brand);
  }

  .dm-thread-nickname-save:hover:not(:disabled) {
    background: var(--brand-hover);
  }

  .dm-thread-nickname-cancel {
    background: transparent;
    color: var(--text-muted);
    border: 1px solid var(--border);
  }

  .dm-thread-nickname-cancel:hover:not(:disabled) {
    color: var(--text-primary);
  }

  .dm-thread-nickname-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .dm-thread-nickname-error {
    margin: 4px 0 0 0;
    font-size: 0.75rem;
    color: var(--danger);
  }

  .dm-thread-messages-wrap {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .dm-thread-messages {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 24px;
  }

  .dm-thread-jump {
    position: absolute;
    left: 50%;
    bottom: 16px;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 14px;
    font-size: 0.8125rem;
    color: var(--text-primary);
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-radius: 999px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
    cursor: pointer;
    outline: none;
  }

  .dm-thread-jump:hover {
    background: var(--bg-hover);
  }

  .dm-thread-jump--unseen {
    color: var(--on-brand);
    background: var(--brand);
    border-color: var(--brand);
  }

  .dm-thread-jump--unseen:hover {
    background: var(--brand-hover);
  }

  .dm-thread-jump-icon {
    display: flex;
    align-items: center;
  }

  .dm-thread-load-older {
    margin-bottom: 16px;
  }

  .dm-thread-deleting {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 12px;
    padding: 8px 12px;
    font-size: 0.8125rem;
    color: var(--text-secondary);
    background: var(--bg-hover);
    border: 1px solid var(--border);
    border-radius: 4px;
  }

  .dm-thread-deleting-spinner {
    width: 14px;
    height: 14px;
    border: 2px solid var(--border);
    border-top-color: var(--brand);
    border-radius: 50%;
    animation: dm-thread-deleting-spin 0.7s linear infinite;
    flex-shrink: 0;
  }

  @keyframes dm-thread-deleting-spin {
    to {
      transform: rotate(360deg);
    }
  }

  .load-older-btn {
    padding: 8px 16px;
    font-size: 0.875rem;
    color: var(--text-secondary);
    background: var(--bg-hover);
    border: 1px solid var(--bg-elevated);
    border-radius: 4px;
    cursor: pointer;
    outline: none;
  }

  .load-older-btn:hover:not(:disabled) {
    color: var(--text-primary);
    background: var(--border);
  }

  .load-older-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .dm-thread-placeholder {
    font-size: 0.875rem;
    color: var(--text-muted);
    margin: 0;
  }

  .dm-thread-typing {
    font-size: 0.8125rem;
    color: var(--text-muted);
    margin: 0;
    padding: 4px 24px 8px;
    font-style: italic;
  }

  .dm-thread-error {
    font-size: 0.875rem;
    color: var(--danger);
    margin: 0;
    padding: 8px 24px;
    background-color: rgba(237, 66, 69, 0.1);
    border-top: 1px solid var(--bg-elevated);
  }

  .dm-delete-confirm-message {
    color: var(--text-secondary);
    font-size: 0.9375rem;
    margin: 0 0 20px 0;
    line-height: 1.5;
  }

  .dm-delete-confirm-actions {
    display: flex;
    justify-content: flex-end;
    gap: 12px;
    margin-top: 8px;
  }

  .dm-delete-confirm-cancel {
    padding: 8px 16px;
    background: transparent;
    border: 1px solid var(--border);
    border-radius: 8px;
    color: var(--text-secondary);
    font-size: 0.9375rem;
    cursor: pointer;
  }

  .dm-delete-confirm-cancel:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .dm-delete-confirm-delete {
    padding: 8px 16px;
    background: var(--danger);
    border: none;
    border-radius: 8px;
    color: #fff;
    font-size: 0.9375rem;
    cursor: pointer;
  }

  .dm-delete-confirm-delete:hover {
    filter: brightness(0.9);
  }
</style>
