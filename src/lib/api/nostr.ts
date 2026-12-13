import { invoke } from "./index";
import type { TreasurySafeEntry } from "../treasury/treasury-safes";
import type { VirtualBucket } from "../mls/virtual-channel-bucket";
import { dmLog } from "../utils/dm-debug";
import { isHttpsUrl } from "../utils/profile";

/**
 * Represents a user status
 */
export interface Status {
  title: string;
  purpose: string;
  url: string;
}

/**
 * Represents a user profile
 */
export interface NostrProfile {
  id: string;
  name: string;
  avatar: string;
  last_read: string;
  status: Status;
  last_updated: number;
  typing_until: number;
  mine: boolean;
  // Extended fields from Rust backend
  display_name: string;
  nickname: string;
  lud06: string;
  lud16: string;
  banner: string;
  about: string;
  website: string;
  nip05: string;
  /** Local-only: hidden from DM lists; incoming DMs discarded after decrypt. */
  blocked?: boolean;
  /** Local-only block source: `blocked` or `reported`. */
  block_reason?: string | null;
  bot: boolean;
  // Cached image paths (for offline support)
  avatar_cached: string;
  banner_cached: string;
}

/**
 * Fetch a Nostr profile from the Rust backend cache
 * @param npub - The npub (bech32 format) of the user
 * @returns Promise with the user's profile data
 */
export async function fetchNostrProfile(npub: string): Promise<NostrProfile> {
  return await invoke('get_profile', { npub });
}

/**
 * Load a profile from Nostr relays (triggers background fetch and caching)
 * @param npub - The npub (bech32 format) of the user
 * @returns Promise with boolean indicating if load was initiated
 */
export async function loadNostrProfile(npub: string): Promise<boolean> {
  return await invoke('load_profile', { npub });
}

/**
 * Force immediate refresh of a profile from Nostr (critical priority)
 * @param npub - The npub (bech32 format) of the user
 */
export async function refreshProfileNow(npub: string): Promise<void> {
  return await invoke('refresh_profile_now', { npub });
}

/**
 * Fetch DMs from Nostr relays (backend: fetch_messages).
 * Pulls Gift Wraps (kind 1059) for our pubkey, unwraps and stores in state/DB, then emits init_finished with profiles + chats.
 * Call after login so DMs are loaded from relays.
 */
export async function fetchMessages(init: boolean, relayUrl?: string): Promise<void> {
  dmLog('fetch_messages', { init, relayUrl: relayUrl ?? null });
  await invoke('fetch_messages', {
    init,
    relay_url: relayUrl ?? null,
  });
  dmLog('fetch_messages done', { init });
}

/**
 * Start live subscriptions for DMs and group messages (backend: notifs).
 * Subscribes to Gift Wrap (kind 1059) and MlsGroupMessage (kind 444); relays then push new events.
 * Call after init_finished so new messages arrive via push, not polling.
 */
export async function startNotifs(): Promise<boolean> {
  dmLog('notifs() starting live subscriptions');
  const ok = (await invoke('notifs')) as boolean;
  dmLog('notifs() done', ok);
  return ok;
}

/**
 * Get total message count for a DM chat (backend: get_chat_message_count).
 * Used for pagination / "load older".
 */
export async function getChatMessageCount(chatId: string): Promise<number> {
  dmLog('get_chat_message_count', { chatId: chatId.slice(0, 20) + '…' });
  const count = (await invoke('get_chat_message_count', { chatId })) as number;
  dmLog('get_chat_message_count result', { count });
  return count;
}

/**
 * Delete a DM chat and all its messages from the backend (DB + in-memory state).
 * chatId is the other party's npub. Prefer startDeleteDmChat() for optimistic Friends removal.
 */
export async function deleteDmChatBackend(chatId: string): Promise<void> {
  await invoke('delete_dm_chat', { chatId });
}

/** Paginated chat row from `get_message_views`. Extra Message fields may also be present. */
export type MessageViewDto = {
  id: string;
  content: string;
  at: number;
  mine: boolean;
  npub?: string;
  virtual_bucket?: string | null;
  pending?: boolean;
  failed?: boolean;
};

/**
 * Get paginated messages for a DM chat (backend: `get_message_views`).
 * chat_id = npub for DMs; reads from backend DB (filled by fetch_messages from relays).
 * Optional `virtualBucketFilter` narrows MLS timeline rows when the backend persists buckets (single-group virtual channels).
 */
export async function getDmMessages(
  chatId: string,
  limit: number,
  offset: number,
  options?: { virtualBucketFilter?: VirtualBucket | null }
): Promise<MessageViewDto[]> {
  dmLog('get_message_views', { chatId: chatId.slice(0, 20) + '…', limit, offset });
  const msgs = (await invoke('get_message_views', {
    chatId,
    limit,
    offset,
    virtualBucketFilter: options?.virtualBucketFilter ?? null,
  })) as MessageViewDto[];
  dmLog('get_message_views result', { count: msgs.length });
  return msgs;
}

/** Re-apply governance/treasury automation side effects from persisted MLS rows (e.g. sponsor deploy). */
export async function replayMlsAutomationSideEffects(chatId: string): Promise<void> {
  const id = chatId.trim();
  if (!id) return;
  await invoke('replay_mls_automation_side_effects', { chatId: id });
}

/**
 * Queue all profiles in backend state for sync from Nostr.
 * Call after init_finished so contacts' names and PFPs fill in over time.
 * Backend: sync_all_profiles.
 */
export async function syncAllProfiles(): Promise<void> {
  dmLog('sync_all_profiles');
  await invoke('sync_all_profiles');
  dmLog('sync_all_profiles done');
}

export interface Kind0PublishReceipt {
  eventId: string;
  successCount: number;
  verifiedCount: number;
  connectedWriteCount: number;
}

/**
 * Update own profile and publish to Nostr.
 * Backend: update_profile. Pass current avatar/banner to preserve when only changing name/about.
 */
export async function updateProfile(params: {
  name: string;
  avatar: string;
  banner: string;
  about: string;
}): Promise<Kind0PublishReceipt> {
  dmLog('update_profile', { nameLen: params.name?.length ?? 0 });
  const receipt = await invoke<Kind0PublishReceipt>('update_profile', {
    name: params.name ?? '',
    avatar: params.avatar ?? '',
    banner: params.banner ?? '',
    about: params.about ?? '',
  });
  dmLog('update_profile result', { ok: true, verifiedCount: receipt?.verifiedCount });
  return receipt;
}

/** Publish kind 0 with `name` and `display_name` both set to the chain username. */
export async function publishBoundUsername(params: {
  name: string;
  avatar: string;
  banner: string;
  about: string;
}): Promise<Kind0PublishReceipt> {
  dmLog('publish_bound_username', { nameLen: params.name?.length ?? 0 });
  const receipt = await invoke<Kind0PublishReceipt>('publish_bound_username', {
    name: params.name ?? '',
    avatar: params.avatar ?? '',
    banner: params.banner ?? '',
    about: params.about ?? '',
  });
  dmLog('publish_bound_username result', { ok: true, verifiedCount: receipt?.verifiedCount });
  return receipt;
}

/**
 * Upload avatar or banner image to Blossom; returns URL.
 * Use the returned URL in update_profile for avatar or banner.
 * Backend: upload_avatar. Emits profile_upload_progress.
 */
export async function uploadAvatar(
  bytes: string,
  uploadType: 'avatar' | 'banner'
): Promise<string> {
  dmLog('upload_avatar', { uploadType });
  const url = (await invoke('upload_avatar', {
    bytes,
    uploadType,
  })) as string;
  dmLog('upload_avatar result', { urlLen: url?.length ?? 0 });
  return url;
}

/**
 * Get a resized/compressed preview of a local image as a base64 data URI.
 * Backend: get_image_preview_base64.
 */
export async function getImagePreviewBase64(filePath: string, quality: number): Promise<string> {
  return (await invoke('get_image_preview_base64', {
    filePath,
    quality,
  })) as string;
}

/**
 * Set local nickname for a contact. Backend emits profile_nick_changed.
 */
export async function setNickname(npub: string, nickname: string): Promise<boolean> {
  dmLog('set_nickname', { npub: npub.slice(0, 20) + '…', nicknameLen: nickname?.length ?? 0 });
  const ok = (await invoke('set_nickname', { npub, nickname: nickname ?? '' })) as boolean;
  dmLog('set_nickname result', { ok });
  return ok;
}

/** Toggle local DM block for a contact. Relays still deliver gift wraps; backend drops payload after decrypt. */
export async function toggleDmBlock(npub: string): Promise<boolean> {
  return (await invoke('toggle_blocked', { npub })) as boolean;
}

/** Local report: block and hide. Nothing is published to Nostr. */
export async function reportDmPeer(npub: string): Promise<void> {
  await invoke('report_dm_peer', { npub });
}

export type DmMessagePolicy = 'everyone' | 'squads' | 'nobody';

export type DmRequestMetaDto = {
  peerNpub: string;
  firstSeenAt: number;
  tier: string;
  verifiedUsername: boolean;
};

export type DmRequestClassifyInputDto = {
  peerNpub: string;
  firstSeenAt: number;
  tier: string;
  firstInboundText: string;
  inboundInBurstWindow: number;
  noProfile: boolean;
  sharesSquad: boolean;
  messagedBefore: boolean;
  verifiedUsername: boolean;
};

export type DmRequestTierWrite = {
  peerNpub: string;
  tier: string;
  verifiedUsername: boolean;
};

export async function getDmMessagePolicy(): Promise<DmMessagePolicy> {
  const raw = (await invoke('get_dm_message_policy')) as string;
  if (raw === 'squads' || raw === 'nobody') return raw;
  return 'everyone';
}

export async function setDmMessagePolicy(policy: DmMessagePolicy): Promise<void> {
  await invoke('set_dm_message_policy', { policy });
}

export async function listDmRequestClassifyInputs(): Promise<DmRequestClassifyInputDto[]> {
  return invoke<DmRequestClassifyInputDto[]>('list_dm_request_classify_inputs');
}

export async function setDmRequestTiers(rows: DmRequestTierWrite[]): Promise<void> {
  await invoke('set_dm_request_tiers', { rows });
}

export async function purgeStaleSpamDmRequests(): Promise<string[]> {
  return invoke<string[]>('purge_stale_spam_dm_requests');
}

export async function acceptDmRequest(npubs: string[]): Promise<void> {
  await invoke('accept_dm_request', { npubs });
}

/**
 * Queue profile sync for a contact (e.g. when opening a DM).
 * Backend: queue_profile_sync.
 */
export async function queueProfileSync(
  npub: string,
  priority: 'low' | 'medium' | 'high' | 'critical' = 'medium',
  forceRefresh = false
): Promise<void> {
  dmLog('queue_profile_sync', { npub: npub.slice(0, 20) + '…', priority, forceRefresh });
  return await invoke('queue_profile_sync', {
    npub,
    priority,
    force_refresh: forceRefresh,
  });
}

/** Opening a DM always re-fetches Kind 0 even when a name/avatar is already cached. */
export async function queueProfileSyncForOpenDm(npub: string): Promise<void> {
  return queueProfileSync(npub, 'high', true);
}

/** Opening an MLS channel queues Kind 0 for every participant. */
export async function queueChatProfilesSync(
  chatId: string,
  isOpening = true
): Promise<void> {
  dmLog('queue_chat_profiles_sync', { chatId: chatId.slice(0, 20) + '…', isOpening });
  return await invoke('queue_chat_profiles_sync', { chatId, isOpening });
}

/**
 * Notify the other party that we are typing (backend: start_typing).
 */
export async function startTyping(receiver: string): Promise<boolean> {
  dmLog('start_typing', { receiver: receiver.slice(0, 20) + '…' });
  const ok = (await invoke('start_typing', { receiver })) as boolean;
  return ok;
}

/**
 * Mark a conversation as read up to a message (backend: mark_as_read).
 * Pass last message id when opening or scrolling to bottom.
 */
export async function markAsRead(chatId: string, messageId: string | null): Promise<boolean> {
  dmLog('mark_as_read', { chatId: chatId.slice(0, 20) + '…', messageId: messageId?.slice(0, 12) ?? null });
  const ok = (await invoke('mark_as_read', { chatId, messageId })) as boolean;
  dmLog('mark_as_read result', ok);
  return ok;
}

export type MlsVirtualBucket = 'announcements' | 'inbox' | 'polls' | 'join_requests';

export interface SendDmMessageOptions {
  /** MLS Kind 14 text only; adds rumor tag `pacto_bucket` when set. Ignored for DMs. */
  virtualBucket?: MlsVirtualBucket;
}

/**
 * Send a DM to an npub (NIP-17 gift wrap). Calls backend message command.
 * Also used for group messages: pass group_id as receiver.
 */
export async function sendDmMessage(
  receiver: string,
  content: string,
  repliedTo: string = '',
  options?: SendDmMessageOptions | null
): Promise<boolean> {
  dmLog('message (send DM)', { receiver: receiver.slice(0, 20) + '…', contentLen: content.length, repliedTo: repliedTo || '(none)' });
  const ok = (await invoke('message', {
    receiver,
    content,
    repliedTo,
    file: null,
    virtualBucket: options?.virtualBucket ?? null,
  })) as boolean;
  dmLog('message result', { ok });
  return ok;
}

/** React to a message with an emoji. Backend: react_to_message. */
export async function reactToMessage(
  referenceId: string,
  chatId: string,
  emoji: string
): Promise<boolean> {
  dmLog('react_to_message', {
    referenceId: referenceId.slice(0, 20) + '…',
    chatId: chatId.slice(0, 20) + '…',
    emoji,
  });
  const ok = (await invoke('react_to_message', { referenceId, chatId, emoji })) as boolean;
  dmLog('react_to_message result', { ok });
  return ok;
}

/**
 * Replace the text of one of your own messages (DM npub or MLS group id as `chatId`).
 * The update arrives through `message_update`. Backend: edit_message.
 */
export async function editMessage(
  messageId: string,
  chatId: string,
  newContent: string
): Promise<string> {
  dmLog('edit_message', {
    messageId: messageId.slice(0, 12),
    chatId: chatId.slice(0, 20) + '…',
    contentLen: newContent.length,
  });
  return (await invoke('edit_message', { messageId, chatId, newContent })) as string;
}

/** Fetch OpenGraph/link-preview metadata for a message containing a URL. Backend: fetch_msg_metadata. */
export async function fetchMsgMetadata(chatId: string, msgId: string, urls: string[]): Promise<boolean> {
  dmLog('fetch_msg_metadata', { chatId: chatId.slice(0, 20) + '…', msgId: msgId.slice(0, 12) });
  const ok = (await invoke('fetch_msg_metadata', { chatId, msgId, urls })) as boolean;
  dmLog('fetch_msg_metadata result', { ok });
  return ok;
}

/** Send a file as an attachment. Backend: send_file_bytes. */
export async function sendFileBytes(
  receiver: string,
  repliedTo: string,
  fileBytes: number[] | Uint8Array,
  fileName: string,
  useCompression: boolean,
  content: string,
  virtualBucket?: MlsVirtualBucket | null,
): Promise<boolean> {
  dmLog('send_file_bytes', {
    receiver: receiver.slice(0, 20) + '…',
    fileName,
    fileBytesLen: fileBytes.length,
    useCompression,
    contentLen: content.length,
  });
  const ok = (await invoke('send_file_bytes', {
    receiver,
    repliedTo,
    fileBytes,
    fileName,
    useCompression,
    content,
    virtualBucket: virtualBucket ?? null,
  })) as boolean;
  dmLog('send_file_bytes result', { ok });
  return ok;
}

/** Download an attachment for a message; rejects with a user-facing reason. Success arrives as
 * `message_update`. Backend: download_attachment. */
export async function downloadAttachment(
  npub: string,
  msgId: string,
  attachmentId: string
): Promise<void> {
  dmLog('download_attachment', {
    npub: npub.slice(0, 20) + '…',
    msgId: msgId.slice(0, 20) + '…',
    attachmentId,
  });
  await invoke('download_attachment', { npub, msgId, attachmentId });
}

/** Save an attachment's decrypted file via a native save dialog. Backend: save_attachment_as.
 * Returns the saved path, or an empty string if the user cancelled the dialog. */
export async function saveAttachmentAs(
  chatId: string,
  messageId: string,
  attachmentId: string
): Promise<string> {
  dmLog('save_attachment_as', {
    chatId: chatId.slice(0, 20) + '…',
    messageId: messageId.slice(0, 20) + '…',
    attachmentId,
  });
  const path = (await invoke('save_attachment_as', {
    npub: chatId,
    msgId: messageId,
    attachmentId,
  })) as string;
  dmLog('save_attachment_as result', { path });
  return path;
}

/** Fetch or cache a remote image locally. Backend: get_or_cache_image. Returns local path or null. */
export async function getOrCacheImage(
  url: string,
  imageType: string
): Promise<string | null> {
  dmLog('get_or_cache_image', { url: url.slice(0, 60) + '…', imageType });
  const path = (await invoke('get_or_cache_image', { url, imageType })) as string | null;
  dmLog('get_or_cache_image result', { cached: !!path });
  return path;
}

/** Decode a blurhash to a base64 data URL. Backend: decode_blurhash. */
export async function decodeBlurhash(
  blurhash: string,
  width: number,
  height: number
): Promise<string> {
  dmLog('decode_blurhash', { blurhash: blurhash.slice(0, 12) + '…', width, height });
  const dataUrl = (await invoke('decode_blurhash', { blurhash, width, height })) as string;
  dmLog('decode_blurhash result', { hasDataUrl: !!dataUrl });
  return dataUrl;
}

// --- MLS / Squads ---

/** Pending MLS welcome (invite). Backend: SimpleWelcome. */
export interface PendingMlsWelcome {
  id: string;
  wrapper_event_id: string;
  nostr_group_id: string;
  group_name: string;
  group_description: string | null;
  group_image_url?: string | null;
  group_admin_pubkeys: string[];
  group_relays: string[];
  welcomer: string;
  member_count: number;
}

/** MLS group members. Backend: GroupMembers. */
export interface MlsGroupMembers {
  group_id: string;
  members: string[];
  admins: string[];
  pending_welcomes: string[];
}

/** Member left out of a create due to no/unfetchable/unusable key package. */
export interface SkippedMember {
  npub: string;
  reason: string;
}

/** Member added to the engine group whose welcome delivery failed; retry via invite_member_to_group. */
export interface UndeliveredInvite {
  npub: string;
  reason: string;
}

export interface GroupChatCreated {
  groupId: string;
  skippedMembers: SkippedMember[];
  pendingInvites: UndeliveredInvite[];
}

/** NIP-28 kind 40. Returns the event id used as the channel id. */
export async function createPublicChannel(name: string): Promise<string> {
  return (await invoke('create_public_channel', { name })) as string;
}

/** NIP-28 kind 42 on a public channel. */
export async function sendPublicChannelMessage(
  channelId: string,
  content: string,
  repliedTo = '',
): Promise<boolean> {
  return (await invoke('send_public_channel_message', {
    channelId,
    content,
    repliedTo,
  })) as boolean;
}

/** Replace the set of public channel ids the backend stores kind 42s for. */
export async function watchPublicChannels(channelIds: string[]): Promise<void> {
  await invoke('watch_public_channels', { channelIds });
}

/**
 * Create a new MLS group (channel). Backend: create_group_chat.
 * Returns group_id (hex) plus members skipped for unusable key packages. Emits mls_group_initial_sync.
 */
export async function createGroupChat(
  groupName: string,
  memberIds: string[]
): Promise<GroupChatCreated> {
  dmLog('create_group_chat', { groupName: groupName.slice(0, 20), memberCount: memberIds.length });
  const result = (await invoke('create_group_chat', {
    groupName,
    memberIds,
  })) as { groupId: string; skippedMembers?: SkippedMember[]; pendingInvites?: UndeliveredInvite[] };
  dmLog('create_group_chat result', { groupId: result.groupId?.slice(0, 16) + '…' });
  return {
    groupId: result.groupId,
    skippedMembers: result.skippedMembers ?? [],
    pendingInvites: result.pendingInvites ?? [],
  };
}

/**
 * List MLS group IDs the user is in. Backend: list_mls_groups.
 */
export async function listMlsGroups(): Promise<string[]> {
  dmLog('list_mls_groups');
  const ids = (await invoke('list_mls_groups')) as string[];
  dmLog('list_mls_groups result', { count: ids.length });
  return ids;
}

/** Publish a fresh local KeyPackage before asking an admin to restore missing membership. */
export async function regenerateDeviceKeypackage(): Promise<void> {
  await invoke('regenerate_device_keypackage', { cache: false });
}

/**
 * Get first stored Safe address for a parent (legacy). Prefer `listParentTreasurySafes`.
 */
export async function getSafe(parentId: string): Promise<string | null> {
  const addr = (await invoke('get_safe', { parentId })) as string | null;
  return addr ?? null;
}

/**
 * Replace all treasury rows for this parent with a single Sepolia Safe. Prefer `addParentTreasurySafe` for multi-Safe.
 */
export async function setSafe(parentId: string, safeAddress: string): Promise<void> {
  await invoke('set_safe', { parentId, safeAddress });
}

/** All linked Safes for a parent, ordered by `createdAtMs`. Backend: list_parent_treasury_safes. */
export async function listParentTreasurySafes(parentId: string): Promise<TreasurySafeEntry[]> {
  return (await invoke('list_parent_treasury_safes', { parentId })) as TreasurySafeEntry[];
}

/** Idempotent upsert of one treasury row. Backend: add_parent_treasury_safe. */
export async function addParentTreasurySafe(
  parentId: string,
  safeAddress: string,
  options?: { chain?: string; label?: string; entryId?: string }
): Promise<void> {
  await invoke('add_parent_treasury_safe', {
    parentId,
    safeAddress,
    chain: options?.chain ?? null,
    label: options?.label ?? null,
    entryId: options?.entryId ?? null,
  });
}

/** MLS group metadata (from get_mls_group_metadata). */
export interface MlsGroupMetadataItem {
  group_id: string;
  name: string;
  engine_group_id?: string;
  creator_pubkey?: string;
  avatar_ref?: string | null;
  created_at?: number;
  updated_at?: number;
  evicted?: boolean;
  pending_welcomes?: string[];
}

/**
 * Get metadata for all MLS groups. Backend: get_mls_group_metadata.
 * Returns array of group metadata objects (shape from backend DB).
 */
export async function getMlsGroupMetadata(): Promise<MlsGroupMetadataItem[]> {
  dmLog('get_mls_group_metadata');
  const meta = (await invoke('get_mls_group_metadata')) as MlsGroupMetadataItem[];
  dmLog('get_mls_group_metadata result', { count: meta.length });
  return meta;
}

/** A squad channel whose local MLS state was archived during the MDK upgrade. */
export interface MlsStoreResetGroupState {
  groupId: string;
  stateLost: boolean;
  adminNpubs: string[];
  singleAdmin: boolean;
}

export async function getMlsStoreResetState(): Promise<MlsStoreResetGroupState[]> {
  return (await invoke('get_mls_store_reset_state')) as MlsStoreResetGroupState[];
}

/** Structured payload for squad / squad-pair invite (DM until RNF-4 Pacto App thread). */
export interface SquadInvitePayload {
  type: 'squad_invite';
  squadName: string;
  groupId: string;
  kind?: 'squad' | 'squad-pair';
  pairedSquads?: [{ id: string; name: string }, { id: string; name: string }];
  invitedByNpub?: string;
  /** Consent claim correlation; admitters match this after Accept. */
  inviteId?: string;
  /** Announcements members who may run admit when invitee Accepts. */
  admitterNpubs?: string[];
  /** Optional squad PFP URL at invite time. */
  iconUrl?: string;
}

const SQUAD_INVITE_TYPE = 'squad_invite';

export function parseSquadInviteMessage(content: string): SquadInvitePayload | null {
  try {
    const parsed = JSON.parse(content) as unknown;
    if (parsed && typeof parsed === 'object' && (parsed as { type?: string }).type === SQUAD_INVITE_TYPE) {
      const p = parsed as { squadName?: string; groupId?: string };
      if (typeof p.squadName === 'string' && typeof p.groupId === 'string') {
        const raw = parsed as SquadInvitePayload;
        const admitterNpubs = Array.isArray(raw.admitterNpubs)
          ? raw.admitterNpubs.filter((n): n is string => typeof n === 'string' && n.startsWith('npub1'))
          : undefined;
        return {
          type: SQUAD_INVITE_TYPE,
          squadName: raw.squadName,
          groupId: raw.groupId,
          kind: raw.kind === 'squad-pair' ? 'squad-pair' : raw.kind === 'squad' ? 'squad' : undefined,
          pairedSquads: raw.pairedSquads,
          invitedByNpub: typeof raw.invitedByNpub === 'string' ? raw.invitedByNpub : undefined,
          inviteId: typeof raw.inviteId === 'string' ? raw.inviteId : undefined,
          admitterNpubs: admitterNpubs?.length ? admitterNpubs : undefined,
          iconUrl:
            typeof raw.iconUrl === 'string' && isHttpsUrl(raw.iconUrl)
              ? raw.iconUrl.trim()
              : undefined,
        };
      }
    }
  } catch {
    // not JSON or invalid shape
  }
  return null;
}

export function formatSquadInviteMessage(payload: SquadInvitePayload): string {
  return JSON.stringify(payload);
}

/** Payload for "new channel in existing squad" DM (not a new squad invite). */
export interface ChannelInSquadPayload {
  type: 'channel_in_squad';
  squadName: string;
  announcementsGroupId: string;
  channelGroupId: string;
  channelName: string;
}

const CHANNEL_IN_SQUAD_TYPE = 'channel_in_squad';

export function parseChannelInSquadMessage(content: string): ChannelInSquadPayload | null {
  try {
    const parsed = JSON.parse(content) as unknown;
    if (parsed && typeof parsed === 'object' && (parsed as { type?: string }).type === CHANNEL_IN_SQUAD_TYPE) {
      const p = parsed as { squadName?: string; announcementsGroupId?: string; channelGroupId?: string; channelName?: string };
      if (
        typeof p.squadName === 'string' &&
        typeof p.announcementsGroupId === 'string' &&
        typeof p.channelGroupId === 'string' &&
        typeof p.channelName === 'string'
      ) {
        return {
          type: CHANNEL_IN_SQUAD_TYPE,
          squadName: p.squadName,
          announcementsGroupId: p.announcementsGroupId,
          channelGroupId: p.channelGroupId,
          channelName: p.channelName,
        };
      }
    }
  } catch {
    // not JSON or invalid shape
  }
  return null;
}

export function formatChannelInSquadMessage(payload: ChannelInSquadPayload): string {
  return JSON.stringify(payload);
}

/**
 * List pending MLS welcomes (invites). Backend: list_pending_mls_welcomes.
 */
export async function listPendingMlsWelcomes(): Promise<PendingMlsWelcome[]> {
  dmLog('list_pending_mls_welcomes');
  console.log('[Squad/Invite] listPendingMlsWelcomes: calling backend…');
  const list = (await invoke('list_pending_mls_welcomes')) as PendingMlsWelcome[];
  dmLog('list_pending_mls_welcomes result', { count: list.length });
  console.log('[Squad/Invite] listPendingMlsWelcomes: backend returned count=', list.length, list.length > 0 ? 'first=' + JSON.stringify({ nostr_group_id: list[0].nostr_group_id?.slice(0, 16), group_name: list[0].group_name }) : '');
  return list;
}

/**
 * Accept an MLS welcome (join group). Backend: accept_mls_welcome.
 * Pass welcome event id (hex). Emits mls_welcome_accepted / mls_group_updated.
 */
export async function acceptMlsWelcome(welcomeEventIdHex: string): Promise<boolean> {
  dmLog('accept_mls_welcome', { id: welcomeEventIdHex.slice(0, 16) + '…' });
  const ok = (await invoke('accept_mls_welcome', {
    welcomeEventIdHex,
  })) as boolean;
  dmLog('accept_mls_welcome result', { ok });
  return ok;
}

/**
 * Invite a member (npub) to an MLS group. Backend: invite_member_to_group.
 * `isResend`: true for the "Resend invite" action on an already-pending member (backend
 * no-ops if a concurrent call already resolved it); false for a first-time invite or restore.
 */
export async function inviteMemberToGroup(
  groupId: string,
  memberNpub: string,
  isResend = false,
  /** When set, Rust requires FLAG_INVITE_ACCEPT (or FULL) on this parent before MLS add. */
  privilegeParentId?: string | null,
): Promise<void> {
  dmLog('invite_member_to_group', { groupId: groupId.slice(0, 16) + '…', memberNpub: memberNpub.slice(0, 20) + '…' });
  await invoke('invite_member_to_group', {
    groupId,
    memberNpub,
    isResend,
    privilegeParentId: privilegeParentId?.trim() || null,
  });
  dmLog('invite_member_to_group done');
}

/**
 * Get members and admins of an MLS group. Backend: get_mls_group_members.
 */
export async function getMlsGroupMembers(groupId: string): Promise<MlsGroupMembers> {
  dmLog('get_mls_group_members', { groupId: groupId.slice(0, 16) + '…' });
  const result = (await invoke('get_mls_group_members', { groupId })) as MlsGroupMembers;
  dmLog('get_mls_group_members result', { members: result.members?.length ?? 0 });
  return { ...result, pending_welcomes: result.pending_welcomes ?? [] };
}

/**
 * Leave an MLS group. Backend: leave_mls_group.
 */
export async function leaveMlsGroup(groupId: string): Promise<void> {
  dmLog('leave_mls_group', { groupId: groupId.slice(0, 16) + '…' });
  await invoke('leave_mls_group', { groupId });
  dmLog('leave_mls_group done');
}

/**
 * Sync MLS groups (fetch new messages). Backend: sync_mls_groups_now.
 * Pass groupId to sync only that group, or null to sync all.
 */
export async function syncMlsGroupsNow(groupId?: string | null): Promise<{ synced: number; total: number }> {
  dmLog('sync_mls_groups_now', { groupId: groupId ?? '(all)' });
  const [synced, total] = (await invoke('sync_mls_groups_now', {
    groupId: groupId ?? null,
  })) as [number, number];
  dmLog('sync_mls_groups_now result', { synced, total });
  return { synced, total };
}

/**
 * Force a deep rescan: re-walk up to ~30 days of DM history in 2-day slices
 * (stops after 15 consecutive empty slices). Backend: deep_rescan.
 * Rejects with "Already Scanning! ..." if a sync is already in progress.
 */
export async function deepRescan(): Promise<boolean> {
  dmLog('deep_rescan');
  const ok = (await invoke('deep_rescan')) as boolean;
  dmLog('deep_rescan done', ok);
  return ok;
}

/** Local replica row for dashboard polls (SQLite + MLS ingest). */
export interface DashboardPollDto {
  id: string;
  parent_id: string;
  title: string;
  description: string;
  options: { id: string; label: string; weight: number; supporters: number }[];
  created_at_ms: number;
  created_by_npub: string;
  vote_method: 'single' | 'multi' | 'ranked';
  /** Ranked: `"all"` or top N. Absent for single and multi. */
  rank_limit: number | string | null;
  /** Multi cap. Null means no cap. */
  max_selections: number | null;
}

export async function listDashboardPolls(parentId: string): Promise<DashboardPollDto[]> {
  return (await invoke('list_dashboard_polls', { parentId })) as DashboardPollDto[];
}

export async function sendDashboardPollCreate(params: {
  /** MLS chat id for poll rumors — use `resolvePollsMlsGroupId(parent)` (parent announcements scope). */
  mlsGroupId: string;
  parentId: string;
  pollId: string;
  title: string;
  description: string;
  options: { id: string; label: string }[];
  voteMethod?: string | null;
  /** `"all"` or a decimal N. Omit for single and multi. */
  rankLimit?: string | null;
  maxSelections?: number | null;
}): Promise<void> {
  await invoke('send_dashboard_poll_create', {
    mlsGroupId: params.mlsGroupId,
    parentId: params.parentId,
    pollId: params.pollId,
    title: params.title,
    description: params.description,
    options: params.options,
    voteMethod: params.voteMethod ?? null,
    rankLimit: params.rankLimit ?? null,
    maxSelections: params.maxSelections ?? null,
  });
}

/** Re-send stored polls, events, and docs on the announcements group. */
export async function republishSquadTools(parentId: string): Promise<void> {
  await invoke('republish_squad_tools', { parentId });
}

export async function sendDashboardPollVote(params: {
  /** Same MLS scope as create (`resolvePollsMlsGroupId`). */
  mlsGroupId: string;
  parentId: string;
  pollId: string;
  optionIds: string[];
}): Promise<void> {
  await invoke('send_dashboard_poll_vote', {
    mlsGroupId: params.mlsGroupId,
    parentId: params.parentId,
    pollId: params.pollId,
    optionIds: params.optionIds,
  });
}
