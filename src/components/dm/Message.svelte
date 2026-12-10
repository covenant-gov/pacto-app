<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type { MessageEditRequest } from '../../lib/messaging/message-edit';
  import FormattedMessageBody from './FormattedMessageBody.svelte';
  import MessageAttachment from './MessageAttachment.svelte';
  import LinkPreview from './LinkPreview.svelte';
  import MessageActionsMenu from './MessageActionsMenu.svelte';
  import MessageHoverActions from './MessageHoverActions.svelte';
  import MessageEditForm from './MessageEditForm.svelte';
  import MessageEditedLabel from './MessageEditedLabel.svelte';
  import { formatMessageTimestamp } from '../../lib/utils/message-formatting';
  import { summarizeStructuredMessageContent } from '../../lib/messaging/structured-content-notice';
  import { aggregateReactions, isPendingReaction, pendingReactionSent } from '../../lib/messaging/reactions';
  import { getProfileAvatarSrc } from '../../lib/utils/profile';
  import { resolveShownName } from '../../lib/username/shown-name';
  import VerifiedName from '../profile/VerifiedName.svelte';
  import { currentUser } from '../../stores/auth-session';
  import { peerUsernameClaims } from '../../stores/peer-username';
  import { profiles as profilesStore } from '../../stores/profiles';
  import { usernameState } from '../../stores/username';
  import { attachmentKind } from '../../lib/messaging/attachment-display';
  import { getEmojiList, recentEmojisStore, searchEmojis } from '../../stores/emojis';
  import type { Mention } from '../../lib/messaging/mentions';
  import type { NostrProfile } from '../../lib/api/nostr';
  import { t } from 'svelte-i18n';
  import type { Attachment, Reaction, PreviewMetadata, DmMessage, EditEntry } from '../../stores/dm';
  import { observeLinkPreview } from '../../lib/messaging/link-preview-observer';
  import { webPreviewsEnabled } from '../../stores/web-previews';
  import { stripTrackingMarkersEnabled } from '../../stores/strip-tracking-markers';
  import { stripTrackingParamsFromText } from '../../lib/utils/url-tracking';
  import { get } from 'svelte/store';
  import { outboundDeliveryLabel } from '../../lib/dm/resolve-dm-message-presentation';

  interface Props {
    id?: string;
    authorName?: string;
    authorNpub?: string;
    replyAuthorNpub?: string;
    content?: string;
    body?: string;
    mentions?: Mention[];
    rosterNpubs?: string[] | Set<string>;
    profiles?: Record<string, NostrProfile | undefined>;
    currentUserNpub?: string;
    isMentioned?: boolean;
    timestamp?: string;
    avatar?: string;
    /** Hide avatar + name/timestamp; nest under the previous message from the same author. */
    compact?: boolean;
    /** When set, show a reply bar above the body (author + truncated content or "Attachment"). */
    replyToId?: string;
    replyAuthorName?: string;
    replyPreview?: string;
    reactions?: Reaction[];
    attachments?: Attachment[];
    previewMetadata?: PreviewMetadata | null;
    chatId?: string;
    pending?: boolean;
    failed?: boolean;
    onReact?: (messageId: string, emoji: string) => void;
    onCopy?: (messageId: string, text: string) => void;
    onReply?: (messageId: string) => void;
    /** Author replaced the original text. */
    edited?: boolean;
    editHistory?: EditEntry[] | null;
    /** Unix ms until which the author may still edit; `null` when never editable. */
    editableUntil?: number | null;
    /** Send an edit of the displayed body; resolve `true` to close the editor. */
    onEdit?: (messageId: string, newBody: string) => Promise<boolean>;
    editRequest?: MessageEditRequest | null;
    /** Squad chat only; DMs omit it so the menu has no Save to Docs. */
    onSaveToDocs?: (messageId: string, text: string) => void;
  }

  let {
    id = '',
    authorName = '',
    authorNpub = '',
    replyAuthorNpub = '',
    content = '',
    body = '',
    mentions = undefined,
    rosterNpubs = undefined,
    profiles = undefined,
    currentUserNpub = undefined,
    isMentioned = false,
    timestamp = '',
    avatar = '',
    compact = false,
    replyToId = undefined,
    replyAuthorName = undefined,
    replyPreview = undefined,
    reactions = undefined,
    attachments = undefined,
    previewMetadata = undefined,
    chatId = '',
    pending = false,
    failed = false,
    onReact = () => {},
    onCopy = () => {},
    onReply = () => {},
    edited = false,
    editHistory = null,
    editableUntil = null,
    onEdit = undefined,
    editRequest = null,
    onSaveToDocs = undefined,
  }: Props = $props();

  function shownPersonName(personNpub: string): string {
    const map = profiles ?? $profilesStore;
    return resolveShownName({
      npub: personNpub,
      profile: map[personNpub] ?? null,
      chain: {
        selfNpub: currentUserNpub ?? $currentUser?.npub,
        usernameState: $usernameState,
        peerClaims: $peerUsernameClaims,
      },
    }).name;
  }

  const shownAuthorName = $derived(authorNpub ? shownPersonName(authorNpub) : authorName);
  const shownReplyAuthorName = $derived(
    replyAuthorNpub ? shownPersonName(replyAuthorNpub) : (replyAuthorName ?? ''),
  );

  let displayContent = $derived(body || content);
  let deliveryLabel = $derived(outboundDeliveryLabel({ pending, failed }, $t));
  /** Only fields `requestLinkPreview` reads are populated; viewport-triggered via `observeLinkPreview`. */
  let linkPreviewParams = $derived(
    chatId && id
      ? { chatId, message: { id, content, pending, preview_metadata: previewMetadata } as DmMessage }
      : undefined,
  );
  let structuredNotice = $derived(summarizeStructuredMessageContent(displayContent, $t));

  let editing = $state(false);
  let shortcutRequest: MessageEditRequest | null = null;
  $effect(() => {
    const request = editRequest;
    untrack(() => {
      if (request) {
        shortcutRequest = request;
        if (!startEdit()) {
          shortcutRequest = null;
          request.finish();
        }
      } else if (shortcutRequest) {
        shortcutRequest = null;
        editing = false;
      }
    });
  });

  function closeEditor() {
    editing = false;
    const request = shortcutRequest;
    shortcutRequest = null;
    request?.finish();
  }
  /** Re-checked on each menu open so the action disappears once the window closes. */
  let canEditNow = $state(false);

  function editWindowOpen(): boolean {
    return !!onEdit && !structuredNotice && editableUntil != null && Date.now() <= editableUntil;
  }

  function startEdit() {
    closeMenu();
    if (!editWindowOpen()) return false;
    editing = true;
    return true;
  }

  async function saveEdit(newBody: string): Promise<boolean> {
    if (!onEdit) return false;
    const done = await onEdit(id, newBody);
    if (done) closeEditor();
    return done;
  }

  let aggregated = $derived(aggregateReactions(reactions ?? [], currentUserNpub ?? ''));
  /** Telegram-style reactions overlay onto the last attachment when it's an image/video tile; otherwise they sit in normal flow below the content. */
  let lastAttachmentIsTile = $derived.by(() => {
    if (!attachments || attachments.length === 0) return false;
    const last = attachments[attachments.length - 1];
    const kind = attachmentKind(last.extension, last.img_meta != null);
    return kind === 'image' || kind === 'video';
  });
  let reactionsOverlayMedia = $derived(lastAttachmentIsTile && aggregated.length > 0);

  function jumpToMessage(targetId: string) {
    const el = document.getElementById(`msg-${targetId}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function jumpToReply() {
    if (!replyToId) return;
    jumpToMessage(replyToId);
  }

  let menuOpen = $state(false);
  let menuX = $state(0);
  let menuY = $state(0);
  let popoverEl: HTMLElement | undefined = $state();
  let longPressTimer: ReturnType<typeof setTimeout> | undefined;

  /** Combined menu has two panels: the quick-reaction bar + action list, or the expanded emoji picker. */
  let pickerExpanded = $state(false);
  let emojiSearchQuery = $state('');

  const QUICK_REACTIONS = ['🥰', '❤️', '👍', '👎', '🔥', '👏', '😁'];
  const COMMON_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '😡', '🎉', '👏'];
  const EMOJI_PICKER_LIMIT = 60;
  const fullEmojiList = getEmojiList();
  const EMOJI_GRID_ALL = (() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const entry of fullEmojiList) {
      if (seen.has(entry.emoji)) continue;
      seen.add(entry.emoji);
      out.push(entry.emoji);
    }
    return out;
  })();

  let recentEmojis = $derived($recentEmojisStore.map((e) => e.emoji));
  let emojiSearchResults = $derived(
    emojiSearchQuery.trim() ? searchEmojis(emojiSearchQuery.trim()).slice(0, EMOJI_PICKER_LIMIT) : [],
  );
  let quickReactedSet = $derived(new Set(aggregated.filter((r) => r.includesMe).map((r) => r.emoji)));

  let longPressStartX = 0;
  let longPressStartY = 0;

  /** Reactor-list tooltip: at most one chip's tooltip is open at a time. */
  let reactionTooltipEmoji: string | null = $state(null);
  const REACTOR_TOOLTIP_LIMIT = 8;
  let chipLongPressTimer: ReturnType<typeof setTimeout> | undefined;
  let chipLongPressTriggered = false;
  let chipLongPressStartX = 0;
  let chipLongPressStartY = 0;

  async function clampPopover() {
    await tick();
    if (!popoverEl) return;
    const rect = popoverEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = menuX;
    let top = menuY;
    if (left + rect.width > vw - 8) {
      left = Math.max(8, vw - rect.width - 8);
    }
    if (top + rect.height > vh - 8) {
      top = Math.max(8, vh - rect.height - 8);
    }
    if (left !== menuX) menuX = left;
    if (top !== menuY) menuY = top;
  }

  async function openMenu(x: number, y: number) {
    menuX = x;
    menuY = y;
    pickerExpanded = false;
    emojiSearchQuery = '';
    canEditNow = editWindowOpen();
    menuOpen = true;
    await clampPopover();
  }

  function closeMenu() {
    menuOpen = false;
    pickerExpanded = false;
  }

  function handleContextMenu(event: MouseEvent) {
    event.preventDefault();
    openMenu(event.clientX, event.clientY);
  }

  function handlePointerDown(event: PointerEvent) {
    if (event.button !== 0 || longPressTimer) return;
    longPressStartX = event.clientX;
    longPressStartY = event.clientY;
    longPressTimer = setTimeout(() => {
      openMenu(longPressStartX, longPressStartY);
    }, 600);
  }

  function handlePointerMove(event: PointerEvent) {
    if (!longPressTimer) return;
    const dx = event.clientX - longPressStartX;
    const dy = event.clientY - longPressStartY;
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
      clearTimeout(longPressTimer);
      longPressTimer = undefined;
    }
  }

  function handlePointerUp() {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = undefined;
    }
  }

  function handleWindowPointerDown(event: MouseEvent) {
    const target = event.target as Node | null;
    if (menuOpen && !(target && popoverEl?.contains(target))) {
      closeMenu();
    }
    if (reactionTooltipEmoji) {
      const chipEl = target instanceof Element ? target.closest('.reaction-chip') : null;
      const withinTooltip = target instanceof Element ? target.closest('.reactor-tooltip') : null;
      const isOpenChip = chipEl?.getAttribute('data-emoji') === reactionTooltipEmoji;
      if (!isOpenChip && !withinTooltip) {
        reactionTooltipEmoji = null;
      }
    }
  }

  function firstGraphemeCluster(text: string): string {
    if (!text) return '';
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
      const iter = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)[Symbol.iterator]();
      const first = iter.next().value;
      if (first) return first.segment;
    }
    return Array.from(text)[0] ?? '';
  }

  async function expandPicker() {
    pickerExpanded = true;
    emojiSearchQuery = '';
    await clampPopover();
  }

  async function collapsePicker() {
    pickerExpanded = false;
    await clampPopover();
  }

  function reactAndClose(rawEmoji: string) {
    const emoji = firstGraphemeCluster(rawEmoji);
    if (!emoji) {
      closeMenu();
      return;
    }
    const alreadyReacted = aggregated.some((r) => r.emoji === emoji && r.includesMe);
    if (alreadyReacted || isPendingReaction(id, emoji)) {
      closeMenu();
      return;
    }
    pendingReactionSent(id, emoji);
    onReact(id, emoji);
    closeMenu();
  }

  function handleQuickReact(emoji: string) {
    reactAndClose(emoji);
  }

  function handlePickerSelect(rawEmoji: string) {
    reactAndClose(rawEmoji);
  }

  function handleMenuCopy(messageId: string, text: string) {
    closeMenu();
    const copied = get(stripTrackingMarkersEnabled) ? stripTrackingParamsFromText(text) : text;
    onCopy(messageId, copied);
  }

  function handleMenuReply(messageId: string) {
    closeMenu();
    onReply(messageId);
  }

  function handleMenuSaveToDocs(messageId: string, text: string) {
    closeMenu();
    onSaveToDocs?.(messageId, text);
  }

  function handleChipClick(emoji: string, includesMe: boolean) {
    if (chipLongPressTriggered) {
      chipLongPressTriggered = false;
      return;
    }
    if (includesMe) return;
    if (isPendingReaction(id, emoji)) return;
    pendingReactionSent(id, emoji);
    onReact(id, emoji);
  }

  function openChipTooltip(emoji: string) {
    reactionTooltipEmoji = emoji;
  }

  function closeChipTooltip(emoji: string) {
    if (reactionTooltipEmoji === emoji) {
      reactionTooltipEmoji = null;
    }
  }

  function handleChipKeydown(event: KeyboardEvent, emoji: string) {
    if (event.key === 'Escape' && reactionTooltipEmoji === emoji) {
      event.stopPropagation();
      reactionTooltipEmoji = null;
    }
  }

  /** Touch/pen long-press reveals the reactor tooltip without also firing the chip's react-toggle click. */
  function handleChipPointerDown(event: PointerEvent, emoji: string) {
    if (event.pointerType === 'mouse' || chipLongPressTimer) return;
    chipLongPressTriggered = false;
    chipLongPressStartX = event.clientX;
    chipLongPressStartY = event.clientY;
    chipLongPressTimer = setTimeout(() => {
      chipLongPressTriggered = true;
      chipLongPressTimer = undefined;
      reactionTooltipEmoji = emoji;
    }, 600);
  }

  function handleChipPointerMove(event: PointerEvent) {
    if (!chipLongPressTimer) return;
    const dx = event.clientX - chipLongPressStartX;
    const dy = event.clientY - chipLongPressStartY;
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
      clearTimeout(chipLongPressTimer);
      chipLongPressTimer = undefined;
    }
  }

  function handleChipPointerUp() {
    if (chipLongPressTimer) {
      clearTimeout(chipLongPressTimer);
      chipLongPressTimer = undefined;
    }
  }
</script>

<svelte:window onpointerdown={handleWindowPointerDown} />

<div
  class="message"
  class:compact
  class:mentioned={isMentioned}
  id={id ? `msg-${id}` : undefined}
  use:observeLinkPreview={linkPreviewParams}
  oncontextmenu={handleContextMenu}
  onpointerdown={handlePointerDown}
  onpointermove={handlePointerMove}
  onpointerup={handlePointerUp}
  onpointercancel={handlePointerUp}
  role="listitem"
  aria-label={$t('messaging.message.fromAuthorAria', { values: { authorName: shownAuthorName } })}
>
  <div class="message-hover-slot" class:open={menuOpen}>
    <MessageHoverActions
      quickReactions={QUICK_REACTIONS}
      reacted={quickReactedSet}
      canEdit={editWindowOpen()}
      canSaveToDocs={!!onSaveToDocs && !structuredNotice}
      onQuickReact={handleQuickReact}
      onMoreReactions={(anchor) => {
        const rect = anchor.getBoundingClientRect();
        void openMenu(rect.left, rect.bottom + 4).then(() => expandPicker());
      }}
      onReply={() => handleMenuReply(id)}
      onCopy={() => handleMenuCopy(id, displayContent)}
      onEdit={() => {
        startEdit();
      }}
      onSaveToDocs={() => handleMenuSaveToDocs(id, displayContent)}
      onMore={(anchor) => {
        const rect = anchor.getBoundingClientRect();
        void openMenu(rect.left, rect.bottom + 4);
      }}
    />
  </div>
  <div class="avatar" aria-hidden={compact ? 'true' : undefined}>
    {#if !compact}
      {#if avatar}
        <img src={avatar} alt={shownAuthorName} />
      {:else}
        <div class="avatar-placeholder">{shownAuthorName.charAt(0).toUpperCase()}</div>
      {/if}
    {/if}
  </div>
  <div class="message-content">
    {#if !compact}
      <div class="message-header">
        <span class="author-name">
          {#if authorNpub}
            <VerifiedName npub={authorNpub} />
          {:else}
            {authorName}
          {/if}
        </span>
        <span class="timestamp"><time datetime={timestamp}>{formatMessageTimestamp(timestamp)}</time></span>
        {#if deliveryLabel}
          <span
            class="message-delivery"
            class:failed
            class:pending={pending && !failed}
            role="status"
          >{deliveryLabel}</span>
        {/if}
        <button
          type="button"
          class="message-options-btn"
          aria-label={$t('messaging.message.optionsAria')}
          title={$t('messaging.message.optionsAria')}
          onclick={(e) => {
            e.stopPropagation();
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
            openMenu(rect.left, rect.bottom + 4);
          }}
        >
          <span aria-hidden="true">⋯</span>
        </button>
      </div>
    {/if}
    {#if compact && deliveryLabel}
      <span
        class="message-delivery compact-delivery"
        class:failed
        class:pending={pending && !failed}
        role="status"
      >{deliveryLabel}</span>
    {/if}
    {#if replyToId && (replyAuthorName != null || replyPreview != null)}
      <div class="msg-reply" role="region" aria-label={$t('messaging.message.replyTo', { values: { name: shownReplyAuthorName || $t('messaging.message.replyToDefault') } })}>
        <button
          type="button"
          class="msg-reply-inner"
          onclick={jumpToReply}
          aria-label={$t('messaging.message.jumpToReply')}
        >
          <span class="msg-reply-author">
            {#if replyAuthorNpub}
              <VerifiedName npub={replyAuthorNpub} />
            {:else}
              {replyAuthorName ?? $t('messaging.message.replyUnknown')}
            {/if}
          </span>
          <span class="msg-reply-preview">{#if replyPreview}{replyPreview}{/if}</span>
        </button>
      </div>
    {/if}
    <div class="message-body">
      {#if editing || structuredNotice || displayContent.trim()}
        <div class="message-text">
          {#if editing}
            <MessageEditForm
              initialBody={displayContent}
              onSave={saveEdit}
              onCancel={closeEditor}
            />
          {:else if structuredNotice}
            <span class="structured-notice">{structuredNotice}</span>
          {:else}
            <FormattedMessageBody content={displayContent} {mentions} {profiles} {rosterNpubs} />
          {/if}
          {#if edited && !editing}
            <MessageEditedLabel messageId={id} {editHistory} />
          {/if}
        </div>
      {/if}
      {#if previewMetadata && $webPreviewsEnabled}
        <LinkPreview metadata={previewMetadata} />
      {/if}
      {#if attachments && attachments.length > 0}
        <div class="message-attachments" aria-label={$t('messaging.message.attachmentsAria')}>
          {#each attachments as attachment (attachment.id)}
            <MessageAttachment
              {attachment}
              {chatId}
              messageId={id}
              authorName={shownAuthorName}
              avatarSrc={avatar}
              {timestamp}
              onShowMessage={jumpToMessage}
            />
          {/each}
        </div>
      {/if}
      {#if aggregated.length > 0}
        <div class="message-reactions" class:overlay-media={reactionsOverlayMedia} role="group" aria-label={$t('messaging.message.reactionsAria')}>
          {#each aggregated as chip (chip.emoji)}
            <div class="reaction-chip-wrap">
              <button
                type="button"
                class="reaction-chip"
                class:own={chip.includesMe}
                data-emoji={chip.emoji}
                aria-pressed={chip.includesMe}
                aria-label="{chip.emoji} {chip.count}"
                aria-haspopup="true"
                aria-expanded={reactionTooltipEmoji === chip.emoji}
                onclick={() => handleChipClick(chip.emoji, chip.includesMe)}
                onmouseenter={() => openChipTooltip(chip.emoji)}
                onmouseleave={() => closeChipTooltip(chip.emoji)}
                onfocus={() => openChipTooltip(chip.emoji)}
                onblur={() => closeChipTooltip(chip.emoji)}
                onkeydown={(e) => handleChipKeydown(e, chip.emoji)}
                onpointerdown={(e) => { e.stopPropagation(); handleChipPointerDown(e, chip.emoji); }}
                onpointermove={(e) => { e.stopPropagation(); handleChipPointerMove(e); }}
                onpointerup={(e) => { e.stopPropagation(); handleChipPointerUp(); }}
                onpointercancel={(e) => { e.stopPropagation(); handleChipPointerUp(); }}
              >
                <span class="reaction-emoji">{chip.emoji}</span>
                <span class="reaction-count">{chip.count}</span>
              </button>
              {#if reactionTooltipEmoji === chip.emoji}
                <div
                  class="reactor-tooltip"
                  role="tooltip"
                  aria-label={$t('messaging.message.reactedWith', { values: { emoji: chip.emoji } })}
                >
                  {#each chip.reactorIds.slice(0, REACTOR_TOOLTIP_LIMIT) as npub (npub)}
                    {@const reactorProfile = (profiles ?? $profilesStore)[npub]}
                    {@const reactorAvatarSrc = getProfileAvatarSrc(reactorProfile)}
                    {@const reactorIsSelf = npub === currentUserNpub}
                    {@const reactorLabel = reactorIsSelf ? $t('messaging.message.authorYou') : shownPersonName(npub)}
                    <div class="reactor-tooltip-entry">
                      {#if reactorAvatarSrc}
                        <img src={reactorAvatarSrc} alt="" class="reactor-tooltip-avatar" />
                      {:else}
                        <div class="reactor-tooltip-avatar reactor-tooltip-avatar-placeholder" aria-hidden="true">
                          {reactorLabel.charAt(0).toUpperCase()}
                        </div>
                      {/if}
                      <span class="reactor-tooltip-name">
                        {#if reactorIsSelf}
                          {reactorLabel}
                        {:else}
                          <VerifiedName {npub} profile={reactorProfile ?? null} />
                        {/if}
                      </span>
                    </div>
                  {/each}
                  {#if chip.reactorIds.length > REACTOR_TOOLTIP_LIMIT}
                    <div class="reactor-tooltip-more">
                      {$t('messaging.message.reactorsMore', { values: { count: chip.reactorIds.length - REACTOR_TOOLTIP_LIMIT } })}
                    </div>
                  {/if}
                </div>
              {/if}
            </div>
          {/each}
        </div>
      {/if}
    </div>
  </div>

  {#if menuOpen}
    <div
      class="message-actions-popover"
      bind:this={popoverEl}
      style="left: {menuX}px; top: {menuY}px;"
      role="menu"
      aria-label={$t('messaging.message.actionsAria')}
      onpointerdown={(e) => e.stopPropagation()}
      onkeydown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          if (pickerExpanded) {
            collapsePicker();
          } else {
            closeMenu();
          }
        }
      }}
      tabindex="-1"
    >
      {#if !pickerExpanded}
        <div class="quick-reaction-bar" role="group" aria-label={$t('messaging.message.quickReactionsAria')}>
          {#each QUICK_REACTIONS as emoji (emoji)}
            <button
              type="button"
              class="quick-reaction-btn"
              class:own={quickReactedSet.has(emoji)}
              aria-pressed={quickReactedSet.has(emoji)}
              aria-label={$t('messaging.message.reactWithAria', { values: { emoji } })}
              title={$t('messaging.message.reactWithAria', { values: { emoji } })}
              onclick={() => handleQuickReact(emoji)}
            >
              {emoji}
            </button>
          {/each}
          <button
            type="button"
            class="quick-reaction-expand"
            aria-label={$t('messaging.message.moreReactionsAria')}
            title={$t('messaging.message.moreReactionsAria')}
            onclick={expandPicker}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
        </div>
        <MessageActionsMenu
          messageId={id}
          text={displayContent}
          canEdit={canEditNow}
          onCopy={handleMenuCopy}
          onReply={handleMenuReply}
          onEdit={startEdit}
          onSaveToDocs={onSaveToDocs && !structuredNotice ? handleMenuSaveToDocs : undefined}
        />
      {:else}
        <div class="reaction-picker-expanded" role="dialog" aria-label={$t('messaging.message.chooseReactionAria')}>
          <div class="reaction-picker-search">
            <button
              type="button"
              class="reaction-picker-back"
              aria-label={$t('messaging.message.backAria')}
              title={$t('messaging.message.backAria')}
              onclick={collapsePicker}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <input
              type="text"
              class="reaction-picker-input"
              placeholder={$t('messaging.message.searchEmojiPlaceholder')}
              aria-label={$t('messaging.message.searchEmojiPlaceholder')}
              bind:value={emojiSearchQuery}
            />
          </div>
          <div class="reaction-picker-scroll">
            {#if !emojiSearchQuery.trim()}
              <div class="reaction-picker-section">
                <span class="reaction-picker-section-title">{$t('messaging.message.frequentlyUsed')}</span>
                <div class="reaction-picker-grid">
                  {#each COMMON_REACTIONS as emoji (emoji)}
                    <button
                      type="button"
                      class="reaction-picker-emoji"
                      aria-label={$t('messaging.message.reactWithAria', { values: { emoji } })}
                      title={$t('messaging.message.reactWithAria', { values: { emoji } })}
                      onclick={() => handlePickerSelect(emoji)}
                    >
                      {emoji}
                    </button>
                  {/each}
                  {#each recentEmojis as emoji (emoji)}
                    {#if !COMMON_REACTIONS.includes(emoji)}
                      <button
                        type="button"
                        class="reaction-picker-emoji"
                        aria-label={$t('messaging.message.reactWithAria', { values: { emoji } })}
                        title={$t('messaging.message.reactWithAria', { values: { emoji } })}
                        onclick={() => handlePickerSelect(emoji)}
                      >
                        {emoji}
                      </button>
                    {/if}
                  {/each}
                </div>
              </div>
              <div class="reaction-picker-section">
                <span class="reaction-picker-section-title">{$t('messaging.message.allEmoji')}</span>
                <div class="reaction-picker-grid">
                  {#each EMOJI_GRID_ALL as emoji (emoji)}
                    <button
                      type="button"
                      class="reaction-picker-emoji"
                      aria-label={$t('messaging.message.reactWithAria', { values: { emoji } })}
                      title={$t('messaging.message.reactWithAria', { values: { emoji } })}
                      onclick={() => handlePickerSelect(emoji)}
                    >
                      {emoji}
                    </button>
                  {/each}
                </div>
              </div>
            {/if}
            {#if emojiSearchResults.length > 0}
              <div class="reaction-picker-grid">
                {#each emojiSearchResults as entry (entry.emoji)}
                  <button
                    type="button"
                    class="reaction-picker-emoji"
                    aria-label={$t('messaging.message.reactWithNamedAria', { values: { emoji: entry.emoji, name: entry.name } })}
                    title={entry.name}
                    onclick={() => handlePickerSelect(entry.emoji)}
                  >
                    {entry.emoji}
                  </button>
                {/each}
              </div>
            {:else if emojiSearchQuery.trim()}
              <div class="reaction-picker-empty">{$t('messaging.message.noMatchingEmoji')}</div>
            {/if}
          </div>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .message {
    display: flex;
    gap: 16px;
    padding: 8px 16px;
    transition: background 0.1s;
    position: relative;
  }

  .message.mentioned {
    background: color-mix(in srgb, var(--brand) 12%, transparent);
  }

  .message.compact {
    padding-top: 2px;
    padding-bottom: 2px;
  }

  .message:hover {
    background: var(--bg-hover);
  }

  .message-hover-slot {
    position: absolute;
    top: 4px;
    right: 8px;
    z-index: 3;
    max-width: calc(100% - 16px);
    opacity: 0;
    pointer-events: none;
  }

  .message:hover .message-hover-slot,
  .message:focus-within .message-hover-slot,
  .message-hover-slot.open {
    opacity: 1;
    pointer-events: auto;
  }

  .avatar {
    width: 40px;
    height: 40px;
    flex-shrink: 0;
    margin-top: 2px;
  }

  .message.compact .avatar {
    height: auto;
    min-height: 0;
    margin-top: 0;
  }

  .avatar img {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    object-fit: cover;
  }

  .avatar-placeholder {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    background: var(--brand);
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--on-brand);
    font-weight: 600;
    font-size: 1rem;
  }

  .message-content {
    flex: 1;
    min-width: 0;
  }

  .message-header {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin-bottom: 2px;
  }

  .author-name {
    color: var(--text-primary);
    font-weight: 500;
    font-size: 0.9375rem;
  }

  .timestamp {
    color: var(--text-muted);
    font-size: 0.75rem;
    font-weight: 400;
  }

  .message-delivery {
    font-size: 0.75rem;
    font-weight: 400;
    color: var(--text-muted);
  }

  .message-delivery.pending {
    color: var(--text-muted);
  }

  .message-delivery.failed {
    color: var(--danger);
  }

  .compact-delivery {
    display: block;
    margin-bottom: 2px;
  }

  .message-options-btn {
    margin-left: auto;
    padding: 2px 6px;
    background: transparent;
    border: none;
    color: var(--text-muted);
    font-size: 1rem;
    line-height: 1;
    cursor: pointer;
    border-radius: 4px;
    opacity: 0;
    transition: opacity 0.1s, background 0.1s;
  }

  .message:hover .message-options-btn,
  .message-options-btn:focus-visible {
    opacity: 1;
  }

  .message-options-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .msg-reply {
    margin-bottom: 6px;
    padding-left: 10px;
    border-left: 3px solid var(--reply-border, var(--brand));
    color: var(--text-muted);
    font-size: 0.8125rem;
    line-height: 1.3;
  }

  .msg-reply-inner {
    display: block;
    width: 100%;
    text-align: left;
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
    color: inherit;
    font: inherit;
  }

  .msg-reply-inner:hover {
    color: var(--text-secondary);
  }

  .msg-reply-author {
    font-weight: 500;
    color: var(--text-secondary);
  }

  .msg-reply-preview {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    margin-top: 2px;
  }

  .message-body {
    position: relative;
  }

  .message-text {
    color: var(--text-secondary);
    font-size: 0.9375rem;
    line-height: 1.375rem;
    word-wrap: break-word;
  }

  .structured-notice {
    color: var(--text-muted);
    font-size: 0.875rem;
  }

  .message-attachments {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 6px;
  }

  .message-reactions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 6px;
  }

  /* Telegram-style: reactions inset onto the bottom-left corner of the trailing
     image/video tile instead of floating as a disconnected row below it. */
  .message-reactions.overlay-media {
    position: absolute;
    left: 10px;
    bottom: 10px;
    margin-top: 0;
    z-index: 2;
  }

  .message-reactions.overlay-media .reaction-chip {
    background: rgba(24, 26, 32, 0.82);
    backdrop-filter: blur(4px);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.45);
  }

  .message-reactions.overlay-media .reaction-chip:hover {
    background: rgba(24, 26, 32, 0.95);
  }

  .message-reactions.overlay-media .reaction-chip.own {
    background: color-mix(in srgb, var(--brand) 55%, transparent);
  }

  .reaction-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    background: var(--bg-elevated);
    border: 1px solid var(--border-subtle);
    border-radius: 12px;
    color: var(--text-secondary);
    font-size: 0.875rem;
    cursor: pointer;
    transition: background 0.1s, border-color 0.1s;
  }

  .reaction-chip:hover {
    background: var(--bg-hover);
  }

  .reaction-chip.own {
    background: color-mix(in srgb, var(--brand) 18%, transparent);
    border-color: var(--brand);
  }

  .reaction-count {
    font-size: 0.75rem;
    color: var(--text-muted);
  }

  .reaction-chip-wrap {
    position: relative;
    display: inline-flex;
  }

  .reactor-tooltip {
    position: absolute;
    bottom: calc(100% + 6px);
    left: 0;
    z-index: 50;
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 160px;
    max-width: 240px;
    max-height: 220px;
    overflow-y: auto;
    padding: 8px;
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
  }

  .reactor-tooltip-entry {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .reactor-tooltip-avatar {
    width: 20px;
    height: 20px;
    flex-shrink: 0;
    border-radius: 50%;
    object-fit: cover;
  }

  .reactor-tooltip-avatar-placeholder {
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--brand);
    color: var(--on-brand);
    font-size: 0.6875rem;
    font-weight: 600;
  }

  .reactor-tooltip-name {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: var(--text-primary);
    font-size: 0.8125rem;
  }

  .reactor-tooltip-more {
    margin-top: 2px;
    padding-top: 4px;
    border-top: 1px solid var(--border-subtle);
    color: var(--text-muted);
    font-size: 0.75rem;
  }

  .message-actions-popover {
    position: fixed;
    z-index: 200;
    display: flex;
    flex-direction: column;
    gap: 6px;
    animation: message-actions-in 0.12s ease-out;
  }

  @keyframes message-actions-in {
    from {
      opacity: 0;
      transform: scale(0.96) translateY(-4px);
    }
    to {
      opacity: 1;
      transform: scale(1) translateY(0);
    }
  }

  .quick-reaction-bar {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 6px 8px;
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-radius: 999px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
    align-self: flex-start;
  }

  .quick-reaction-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    padding: 0;
    background: none;
    border: none;
    border-radius: 50%;
    font-size: 1.5rem;
    line-height: 1;
    cursor: pointer;
    transition: background 0.12s, transform 0.12s;
  }

  .quick-reaction-btn:hover {
    background: var(--bg-hover);
    transform: scale(1.12);
  }

  .quick-reaction-btn:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: -2px;
  }

  .quick-reaction-btn.own {
    background: color-mix(in srgb, var(--brand) 18%, transparent);
  }

  .quick-reaction-expand {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    margin-left: 2px;
    padding: 0;
    background: rgba(255, 255, 255, 0.06);
    border: none;
    border-radius: 50%;
    color: var(--text-secondary);
    cursor: pointer;
    transition: background 0.12s, color 0.12s;
  }

  .quick-reaction-expand:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .quick-reaction-expand:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: -2px;
  }

  .reaction-picker-expanded {
    display: flex;
    flex-direction: column;
    width: 256px;
    max-height: 320px;
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-radius: 10px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
    overflow: hidden;
  }

  .reaction-picker-search {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 6px 8px;
    border-bottom: 1px solid var(--border);
  }

  .reaction-picker-back {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 28px;
    height: 28px;
    padding: 0;
    background: none;
    border: none;
    border-radius: 6px;
    color: var(--text-secondary);
    cursor: pointer;
    transition: background 0.1s, color 0.1s;
  }

  .reaction-picker-back:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .reaction-picker-input {
    width: 100%;
    padding: 6px 10px;
    background: var(--bg-base);
    border: 1px solid var(--border);
    border-radius: 6px;
    color: var(--text-primary);
    font-size: 0.875rem;
    outline: none;
  }

  .reaction-picker-input:focus {
    border-color: var(--brand);
  }

  .reaction-picker-scroll {
    flex: 1;
    overflow-y: auto;
    padding: 8px;
  }

  .reaction-picker-section {
    margin-bottom: 8px;
  }

  .reaction-picker-section-title {
    display: block;
    font-size: 0.75rem;
    color: var(--text-muted);
    margin-bottom: 6px;
    padding: 0 4px;
  }

  .reaction-picker-grid {
    display: grid;
    grid-template-columns: repeat(8, 1fr);
    gap: 4px;
  }

  .reaction-picker-emoji {
    display: flex;
    align-items: center;
    justify-content: center;
    aspect-ratio: 1;
    padding: 0;
    background: none;
    border: 1px solid transparent;
    border-radius: 6px;
    font-size: 1.25rem;
    cursor: pointer;
    transition: background 0.1s, border-color 0.1s;
  }

  .reaction-picker-emoji:hover {
    background: var(--bg-hover);
    border-color: var(--border);
  }

  .reaction-picker-emoji:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: -2px;
  }

  .reaction-picker-empty {
    padding: 12px;
    text-align: center;
    color: var(--text-muted);
    font-size: 0.875rem;
  }
</style>
