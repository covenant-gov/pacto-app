use ::image::{ImageBuffer, ImageEncoder, Rgba};
use nostr_sdk::prelude::*;
use once_cell::sync::Lazy;
use std::collections::HashMap;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager, Runtime};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tokio::sync::Mutex as TokioMutex;

use crate::crypto;
use crate::db::{self, save_chat};
use crate::get_nostr_client;
use crate::image_cache::{self, CacheResult, ImageType};
use crate::net;
use crate::nostr_tags;
use crate::util::{self, calculate_file_hash};
use crate::STATE;
use crate::TAURI_APP;

/// Cached compressed image data
#[derive(Clone)]
pub struct CachedCompressedImage {
    pub bytes: Vec<u8>,
    pub extension: String,
    pub img_meta: Option<ImageMetadata>,
    pub original_size: u64,
    pub compressed_size: u64,
}

/// Global cache for pre-compressed images
static COMPRESSION_CACHE: Lazy<TokioMutex<HashMap<String, Option<CachedCompressedImage>>>> =
    Lazy::new(|| TokioMutex::new(HashMap::new()));

/// Cache for Android file bytes: uri -> (bytes, extension, name, size)
/// This is used to cache file bytes immediately after file selection on Android,
/// before the temporary content URI permission expires.
static ANDROID_FILE_CACHE: Lazy<std::sync::Mutex<HashMap<String, (Vec<u8>, String, String, u64)>>> =
    Lazy::new(|| std::sync::Mutex::new(HashMap::new()));

#[cfg(target_os = "android")]
use crate::android::{clipboard, filesystem};

/// True when at least one relay in the send `Output` acknowledged the event.
/// Used with `gift_wrap_to` on the trusted∩pool set so a non-empty set means a trusted ACK.
pub(crate) fn dm_gift_wrap_output_ok(output: &Output<EventId>) -> bool {
    !output.success.is_empty()
}

pub(crate) use crate::trusted_relays::filter_trusted_relays_in_pool;

async fn trusted_relays_in_pool(client: &Client) -> Vec<RelayUrl> {
    let pool = client.relays().await;
    crate::trusted_relays::trusted_relays_in_pool(&pool)
}

const DM_NO_ACK_ERROR: &str = "no trusted relay acknowledged the gift wrap";
const DM_PUBLISH_MAX_ATTEMPTS: u32 = 12;
const DM_PUBLISH_RETRY_DELAY: std::time::Duration = std::time::Duration::from_secs(5);

#[derive(Debug, Clone, PartialEq)]
pub(crate) enum DmPublishError {
    /// Every trusted relay is disabled or missing from the pool; retrying cannot help.
    NoTrustedRelayInPool,
    Send(String),
}

impl std::fmt::Display for DmPublishError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::NoTrustedRelayInPool => {
                f.write_str("no trusted relays available in the relay pool")
            }
            Self::Send(e) => f.write_str(e),
        }
    }
}

/// Publish a NIP-17 gift wrap to trusted relays still in the pool. Shared by DMs and typing.
pub(crate) async fn gift_wrap_to_trusted_in_pool(
    client: &Client,
    receiver: &PublicKey,
    rumor: UnsignedEvent,
    extra_tags: Vec<Tag>,
) -> Result<Output<EventId>, DmPublishError> {
    let targets = trusted_relays_in_pool(client).await;
    if targets.is_empty() {
        return Err(DmPublishError::NoTrustedRelayInPool);
    }
    client
        .gift_wrap_to(targets, receiver, rumor, extra_tags)
        .await
        .map_err(|e| DmPublishError::Send(e.to_string()))
}

async fn gift_wrap_dm_to_trusted(
    client: &Client,
    receiver: &PublicKey,
    rumor: UnsignedEvent,
) -> Result<Output<EventId>, DmPublishError> {
    gift_wrap_to_trusted_in_pool(client, receiver, rumor, Vec::new()).await
}

/// [`gift_wrap_dm_to_trusted`] with the bounded retry shared by text, file, GIF, reaction and edit DMs.
async fn gift_wrap_dm_to_trusted_with_retry(
    client: &Client,
    receiver: &PublicKey,
    rumor: UnsignedEvent,
) -> Result<Output<EventId>, String> {
    retry_dm_publish(DM_PUBLISH_MAX_ATTEMPTS, DM_PUBLISH_RETRY_DELAY, move || {
        gift_wrap_dm_to_trusted(client, receiver, rumor.clone())
    })
    .await
}

/// Retries until a trusted relay ACKs; an empty trusted∩pool set fails on the first attempt.
async fn retry_dm_publish<F, Fut>(
    max_attempts: u32,
    delay: std::time::Duration,
    mut publish: F,
) -> Result<Output<EventId>, String>
where
    F: FnMut() -> Fut,
    Fut: std::future::Future<Output = Result<Output<EventId>, DmPublishError>>,
{
    let mut attempts = 0u32;
    loop {
        attempts += 1;
        let err = match publish().await {
            Ok(output) if dm_gift_wrap_output_ok(&output) => return Ok(output),
            Ok(_) => DM_NO_ACK_ERROR.to_string(),
            Err(e @ DmPublishError::NoTrustedRelayInPool) => return Err(e.to_string()),
            Err(DmPublishError::Send(e)) => e,
        };
        eprintln!(
            "[DM] gift wrap publish failed (attempt {}/{}): {}",
            attempts, max_attempts, err
        );
        if attempts >= max_attempts {
            return Err(err);
        }
        tokio::time::sleep(delay).await;
    }
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, PartialEq)]
pub struct Message {
    pub id: String,
    pub content: String,
    pub replied_to: String,
    /// Content preview of the replied-to message (fetched from DB, not dependent on cache)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub replied_to_content: Option<String>,
    /// Sender's npub of the replied-to message
    #[serde(skip_serializing_if = "Option::is_none")]
    pub replied_to_npub: Option<String>,
    /// Whether the replied-to message has attachments (for showing attachment icon)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub replied_to_has_attachment: Option<bool>,
    pub preview_metadata: Option<net::SiteMetadata>,
    pub attachments: Vec<Attachment>,
    pub reactions: Vec<Reaction>,
    pub at: u64,
    pub pending: bool,
    pub failed: bool,
    pub mine: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub npub: Option<String>, // Sender's npub (for group chats)
    #[serde(skip_serializing, default)]
    pub wrapper_event_id: Option<String>, // Public giftwrap event ID (for duplicate detection)
    /// Whether this message has been edited
    #[serde(default)]
    pub edited: bool,
    /// Full edit history (original + all edits), ordered chronologically
    #[serde(skip_serializing_if = "Option::is_none")]
    pub edit_history: Option<Vec<EditEntry>>,
    /// When set, persist this Nostr kind in `events` instead of inferring from attachments (e.g. 30078 poll create).
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub rumor_kind: Option<u16>,
    /// Normalized MLS virtual bucket when this row is a timeline message in a group context.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub virtual_bucket: Option<String>,
}

impl Default for Message {
    fn default() -> Self {
        Self {
            id: String::new(),
            content: String::new(),
            replied_to: String::new(),
            replied_to_content: None,
            replied_to_npub: None,
            replied_to_has_attachment: None,
            preview_metadata: None,
            attachments: Vec::new(),
            reactions: Vec::new(),
            at: 0,
            pending: false,
            failed: false,
            mine: false,
            npub: None,
            wrapper_event_id: None,
            edited: false,
            edit_history: None,
            rumor_kind: None,
            virtual_bucket: None,
        }
    }
}

impl Message {
    /// Get an attachment by ID
    /*
    fn get_attachment(&self, id: &str) -> Option<&Attachment> {
        self.attachments.iter().find(|p| p.id == id)
    }
    */

    /// Get an attachment by ID
    pub fn get_attachment_mut(&mut self, id: &str) -> Option<&mut Attachment> {
        self.attachments.iter_mut().find(|p| p.id == id)
    }

    /// Whether an inbound edit came from this message's author inside the edit window.
    /// `dm_peer` is the other party when the message lives in a DM, `None` in a group.
    /// Receive paths also require the DB-backed first-receipt check before mutation.
    pub fn accepts_edit(&self, dm_peer: Option<&str>, edit: EditAuthor, edited_at: u64) -> bool {
        let original = EditAuthor::of_original(self.mine, self.npub.as_deref(), dm_peer);
        self.rumor_kind.is_none() && edit_is_authorized(original, self.at, edit, edited_at)
    }

    /// Apply an edit to this message, updating content and tracking history
    /// Event IDs deduplicate overlapping intake and reconciliation under the state lock.
    pub fn apply_edit(&mut self, event_id: &str, new_content: String, edited_at: u64) -> bool {
        if self
            .edit_history
            .as_ref()
            .is_some_and(|history| history.iter().any(|entry| entry.event_id == event_id))
        {
            return false;
        }
        // Initialize edit history with original content if not present
        if self.edit_history.is_none() {
            self.edit_history = Some(vec![EditEntry {
                event_id: self.id.clone(),
                content: self.content.clone(),
                edited_at: self.at,
            }]);
        }

        if let Some(ref mut history) = self.edit_history {
            // Add new edit to history
            history.push(EditEntry {
                event_id: event_id.to_string(),
                content: new_content,
                edited_at,
            });

            // Keep the original first, even when an edit rounds down to its second.
            history[1..].sort_by_key(|e| e.edited_at);

            // Content is always the latest edit (last in sorted history)
            if let Some(latest) = history.last() {
                self.content = latest.content.clone();
            }
        }

        self.edited = true;
        true
    }

    /// Add a Reaction - if it was not already added
    ///
    /// Dedup key is (author_id, emoji) per message, not the reaction's own
    /// event id — the id is randomly generated per event, so relying on it
    /// alone lets a re-processed or re-sent reaction from the same author
    /// stack duplicate entries (e.g. after an app restart).
    pub fn add_reaction(&mut self, reaction: Reaction, chat_id: Option<&str>) -> bool {
        // Make sure we don't add a duplicate reaction from the same author+emoji
        if !self
            .reactions
            .iter()
            .any(|r| r.author_id == reaction.author_id && r.emoji == reaction.emoji)
        {
            self.reactions.push(reaction);

            // Update the frontend if a Chat ID was provided
            if let Some(chat) = chat_id {
                let handle = TAURI_APP.get().unwrap();
                handle
                    .emit(
                        "message_update",
                        serde_json::json!({
                            "old_id": &self.id,
                            "message": &self,
                            "chat_id": chat
                        }),
                    )
                    .unwrap();
            }
            true
        } else {
            // Reaction was already added previously
            false
        }
    }
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, PartialEq)]
pub struct ImageMetadata {
    /// The Blurhash preview
    pub blurhash: String,
    /// Image pixel width
    pub width: u32,
    /// Image pixel height
    pub height: u32,
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct Attachment {
    /// The SHA256 hash of the file as a unique file ID
    pub id: String,
    // The encryption key
    pub key: String,
    // The encryption nonce
    pub nonce: String,
    /// The file extension
    pub extension: String,
    /// The host URL, typically a NIP-96 server
    pub url: String,
    /// The storage directory path (typically the ~/Downloads folder)
    pub path: String,
    /// The download size of the encrypted file
    pub size: u64,
    /// Image metadata (Visual Media only, i.e: Images, Video Thumbnail, etc)
    pub img_meta: Option<ImageMetadata>,
    /// Whether the file is currently being downloaded or not
    pub downloading: bool,
    /// Whether the file has been downloaded or not
    pub downloaded: bool,
    /// WebXDC topic ID for realtime channels (Mini Apps only)
    /// This is transmitted in the Nostr event and used to derive the realtime channel topic.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub webxdc_topic: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file_name: Option<String>,
}

impl Default for Attachment {
    fn default() -> Self {
        Self {
            id: String::new(),
            key: String::new(),
            nonce: String::new(),
            extension: String::new(),
            url: String::new(),
            path: String::new(),
            size: 0,
            img_meta: None,
            downloading: false,
            downloaded: true,
            webxdc_topic: None,
            file_name: None,
        }
    }
}

/// A simple pre-upload format to associate a byte stream with a file extension
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct AttachmentFile {
    pub bytes: Vec<u8>,
    /// Image metadata (for images only)
    pub img_meta: Option<ImageMetadata>,
    pub extension: String,
    /// Original file name from the sender's device, when available.
    #[serde(default)]
    pub file_name: Option<String>,
}

/// Sanitizes a filename supplied by a remote peer (from an attachment rumor's
/// `filename` tag) before it is ever stored or used as a save-target default.
/// Reduces to the final path segment, strips any leftover separators and
/// `..` markers, rejects empty results, and caps the length to 255 bytes.
pub fn sanitize_incoming_file_name(name: &str) -> Option<String> {
    // Reduce to the final path segment first, so a peer-supplied path can
    // never be used to escape the intended save directory.
    let base = name.rsplit(['/', '\\']).next().unwrap_or(name);

    // Strip any remaining separators and parent-directory markers.
    let mut cleaned = base.replace(['/', '\\'], "");
    while cleaned.contains("..") {
        cleaned = cleaned.replace("..", "");
    }
    let cleaned = cleaned.trim().to_string();

    if cleaned.is_empty() {
        return None;
    }

    const MAX_LEN: usize = 255;
    if cleaned.len() <= MAX_LEN {
        Some(cleaned)
    } else {
        let mut end = MAX_LEN;
        while !cleaned.is_char_boundary(end) {
            end -= 1;
        }
        Some(cleaned[..end].to_string())
    }
}

#[cfg(test)]
mod sanitize_incoming_file_name_tests {
    use super::sanitize_incoming_file_name;

    #[test]
    fn keeps_a_normal_file_name() {
        assert_eq!(
            sanitize_incoming_file_name("vacation-photo.jpg"),
            Some("vacation-photo.jpg".to_string())
        );
    }

    #[test]
    fn strips_parent_directory_segments() {
        assert_eq!(
            sanitize_incoming_file_name("../../etc/passwd"),
            Some("passwd".to_string())
        );
    }

    #[test]
    fn strips_path_separators() {
        assert_eq!(
            sanitize_incoming_file_name("a/b\\c.txt"),
            Some("c.txt".to_string())
        );
        assert_eq!(
            sanitize_incoming_file_name("weird/name\\with..dots.txt"),
            Some("withdots.txt".to_string())
        );
    }

    #[test]
    fn rejects_empty_or_whitespace_names() {
        assert_eq!(sanitize_incoming_file_name(""), None);
        assert_eq!(sanitize_incoming_file_name("   "), None);
        assert_eq!(sanitize_incoming_file_name(".."), None);
        assert_eq!(sanitize_incoming_file_name("../"), None);
    }

    #[test]
    fn truncates_overlong_names_to_255_bytes() {
        let long_name = format!("{}.txt", "a".repeat(400));
        let sanitized = sanitize_incoming_file_name(&long_name).unwrap();
        assert!(sanitized.len() <= 255);
        assert!(sanitized.starts_with("aaa"));
    }
}
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, PartialEq)]
pub struct Reaction {
    pub id: String,
    /// The HEX Event ID of the message being reacted to
    pub reference_id: String,
    /// The bech32 npub of the author
    pub author_id: String,
    /// The emoji of the reaction
    pub emoji: String,
}

#[cfg(test)]
mod add_reaction_dedup_tests {
    use super::{Message, Reaction};

    fn reaction(id: &str, author_id: &str, emoji: &str) -> Reaction {
        Reaction {
            id: id.to_string(),
            reference_id: "msg1".to_string(),
            author_id: author_id.to_string(),
            emoji: emoji.to_string(),
        }
    }

    #[test]
    fn rejects_duplicate_reaction_from_same_author_and_emoji_after_reload() {
        let existing = reaction("event-id-1", "npub1author", "👍");
        // Simulate a freshly loaded Message (e.g. after an app restart) that
        // already has this reaction persisted in `.reactions`.
        let mut message = Message {
            id: "msg1".to_string(),
            reactions: vec![existing],
            ..Default::default()
        };

        // Same author + emoji, but a brand new random event id - as would
        // happen if the same emoji is clicked again after a restart.
        let duplicate = reaction("event-id-2-fresh-random", "npub1author", "👍");
        let was_added = message.add_reaction(duplicate, None);

        assert!(
            !was_added,
            "duplicate author+emoji reaction should be rejected"
        );
        assert_eq!(
            message.reactions.len(),
            1,
            "reactions vec should be unchanged"
        );
    }

    #[test]
    fn allows_different_emoji_from_same_author() {
        let existing = reaction("event-id-1", "npub1author", "👍");
        let mut message = Message {
            id: "msg1".to_string(),
            reactions: vec![existing],
            ..Default::default()
        };

        let different_emoji = reaction("event-id-2", "npub1author", "❤️");
        let was_added = message.add_reaction(different_emoji, None);

        assert!(was_added);
        assert_eq!(message.reactions.len(), 2);
    }
}

/// Seconds after sending during which the author may still edit a message.
/// Mirrored by `EDIT_WINDOW_MS` in `src/lib/messaging/message-edit.ts`.
pub const EDIT_WINDOW_SECS: u64 = 60;

/// Error returned when an edit arrives after the edit window closed.
pub const EDIT_WINDOW_CLOSED_ERROR: &str = "edit window closed";

/// Who wrote a message or an edit, as far as this device can verify.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum EditAuthor<'a> {
    Me,
    Peer(&'a str),
    Unknown,
}

impl<'a> EditAuthor<'a> {
    /// Author of a stored or in-memory message. A row with no sender npub falls
    /// back to `dm_peer` (set only for DMs); in a group it stays `Unknown`.
    pub fn of_original(mine: bool, npub: Option<&'a str>, dm_peer: Option<&'a str>) -> Self {
        match (mine, npub.or(dm_peer)) {
            (true, _) => Self::Me,
            (false, Some(npub)) => Self::Peer(npub),
            (false, None) => Self::Unknown,
        }
    }

    /// Author of an inbound edit rumor.
    pub fn of_edit(mine: bool, npub: Option<&'a str>) -> Self {
        Self::of_original(mine, npub, None)
    }
}

/// Whether an edit may replace a message's content: same verified author, and
/// stamped between the message's own second and `EDIT_WINDOW_SECS` after it
/// (second granularity, so the in-memory and SQLite paths agree). Both stamps
/// come from the author's clock.
pub fn edit_is_authorized(
    original: EditAuthor,
    original_at_ms: u64,
    edit: EditAuthor,
    edited_at_ms: u64,
) -> bool {
    use EditAuthor::*;
    let same_author = match (original, edit) {
        (Me, Me) => true,
        (Peer(a), Peer(b)) => a == b,
        _ => false,
    };
    let (msg_secs, edit_secs) = (original_at_ms / 1000, edited_at_ms / 1000);
    same_author && (msg_secs..=msg_secs + EDIT_WINDOW_SECS).contains(&edit_secs)
}

/// Receipt evidence is local milliseconds persisted on the first insert. An edit
/// may arrive before its original, but never more than 60 seconds after it.
/// Zero or invalid stored timestamps do not provide receipt evidence.
pub fn edit_received_in_time(original_received_at_ms: u64, edit_received_at_ms: u64) -> bool {
    let valid_receipt = |at| (1..=i64::MAX as u64).contains(&at);
    valid_receipt(original_received_at_ms)
        && valid_receipt(edit_received_at_ms)
        && edit_received_at_ms.saturating_sub(original_received_at_ms) <= EDIT_WINDOW_SECS * 1000
}

/// Checks the local user may edit `msg` to `new_content` at `now_ms`.
fn validate_own_edit(msg: &Message, new_content: &str, now_ms: u64) -> Result<(), String> {
    if !msg.mine || msg.pending || msg.failed {
        return Err("Only your own sent messages can be edited".to_string());
    }
    if msg.rumor_kind.is_some() {
        return Err("Structured messages cannot be edited".to_string());
    }
    if new_content.trim().is_empty() {
        return Err("Edited message cannot be empty".to_string());
    }
    let original = EditAuthor::of_original(msg.mine, msg.npub.as_deref(), None);
    if !edit_is_authorized(original, msg.at, EditAuthor::Me, now_ms) {
        return Err(EDIT_WINDOW_CLOSED_ERROR.to_string());
    }
    Ok(())
}

#[cfg(test)]
mod edit_authorization_tests {
    use super::*;
    use EditAuthor::{Me, Peer, Unknown};

    const AT: u64 = 1_700_000_000_250;
    const ALICE: &str = "npub1alice";
    const MALLORY: &str = "npub1mallory";

    fn own_text(at: u64) -> Message {
        Message {
            id: "m1".to_string(),
            content: "helo".to_string(),
            mine: true,
            at,
            ..Default::default()
        }
    }

    fn their_text(npub: Option<&str>) -> Message {
        Message {
            mine: false,
            npub: npub.map(str::to_string),
            ..own_text(AT)
        }
    }

    #[test]
    fn same_author_rule_over_all_pairs() {
        let cases = [
            (Me, Me, true),
            (Me, Peer(MALLORY), false),
            (Me, Unknown, false),
            (Peer(ALICE), Peer(ALICE), true),
            (Peer(ALICE), Peer(MALLORY), false),
            (Peer(ALICE), Me, false),
            (Peer(ALICE), Unknown, false),
            (Unknown, Peer(ALICE), false),
            (Unknown, Me, false),
            (Unknown, Unknown, false),
        ];
        for (original, edit, expected) in cases {
            assert_eq!(
                edit_is_authorized(original, AT, edit, AT + 1_000),
                expected,
                "{original:?} edited by {edit:?}"
            );
        }
    }

    #[test]
    fn edit_rumors_preserve_same_second_reversions() {
        let author = Keys::generate().public_key();
        let reference = EventId::all_zeros();
        let first = build_edit_rumor(reference, "A", author, AT + 100);
        let second = build_edit_rumor(reference, "B", author, AT + 200);
        let reverted = build_edit_rumor(reference, "A", author, AT + 300);
        assert_eq!(first.created_at, reverted.created_at);
        assert_ne!(first.id, second.id);
        assert_ne!(first.id, reverted.id);
        let stored = |rumor: UnsignedEvent| {
            crate::StoredEventBuilder::new()
                .created_at(rumor.created_at.as_secs())
                .tags(
                    rumor
                        .tags
                        .iter()
                        .map(|tag| tag.as_slice().to_vec())
                        .collect(),
                )
                .build()
        };
        assert_eq!(stored(first).timestamp_ms(), AT + 100);
        assert_eq!(stored(reverted).timestamp_ms(), AT + 300);
    }

    #[test]
    fn original_author_resolution() {
        let cases = [
            ((true, None, None), Me),
            ((true, Some(ALICE), Some(ALICE)), Me),
            ((false, Some(ALICE), None), Peer(ALICE)),
            ((false, Some(ALICE), Some(MALLORY)), Peer(ALICE)),
            // DM row with no stored sender: the peer.
            ((false, None, Some(ALICE)), Peer(ALICE)),
            // Group row with no stored sender: unverifiable.
            ((false, None, None), Unknown),
        ];
        for ((mine, npub, dm_peer), expected) in cases {
            assert_eq!(EditAuthor::of_original(mine, npub, dm_peer), expected);
        }
        assert_eq!(EditAuthor::of_edit(true, None), Me);
        assert_eq!(EditAuthor::of_edit(false, Some(ALICE)), Peer(ALICE));
        assert_eq!(EditAuthor::of_edit(false, None), Unknown);
    }

    #[test]
    fn window_bounds() {
        let cases = [
            // Same second as the original, even if earlier in it.
            (AT - 250, true),
            (AT + 59_000, true),
            (AT + 60_000, true),
            (AT + 61_000, false),
            // Dated before the original.
            (AT - 1_000, false),
            (AT - 30_000, false),
            (0, false),
        ];
        for (edited_at, expected) in cases {
            assert_eq!(edit_is_authorized(Me, AT, Me, edited_at), expected);
            assert_eq!(
                edit_is_authorized(Peer(ALICE), AT, Peer(ALICE), edited_at),
                expected
            );
        }
    }

    #[test]
    fn accepts_edit_scopes_null_author_to_dm_peer() {
        let at = AT + 1_000;
        let legacy = their_text(None);
        assert!(legacy.accepts_edit(Some(ALICE), Peer(ALICE), at));
        assert!(!legacy.accepts_edit(Some(ALICE), Peer(MALLORY), at));
        assert!(!legacy.accepts_edit(None, Peer(MALLORY), at));
        assert!(!legacy.accepts_edit(None, Peer(ALICE), at));
        assert!(!their_text(Some(ALICE)).accepts_edit(None, Peer(MALLORY), at));
    }

    #[test]
    fn accepts_edit_then_apply_tracks_history() {
        let mut msg = own_text(AT);
        assert!(msg.accepts_edit(None, Me, AT + 5_000));
        assert!(!msg.accepts_edit(None, Me, AT - 5_000));
        msg.apply_edit("edit-1", "hello".to_string(), AT + 5_000);
        assert!(msg.edited);
        assert_eq!(msg.content, "hello");
        let history = msg.edit_history.as_ref().unwrap();
        assert_eq!(history.len(), 2);
        assert_eq!(history[0].content, "helo");
        assert_eq!(history[1].edited_at, AT + 5_000);
    }

    #[test]
    fn apply_edit_keeps_every_rapid_edit_including_reversions() {
        let mut msg = own_text(AT);
        msg.apply_edit("edit-1", "hello".to_string(), AT);
        msg.apply_edit("edit-2", "hello again".to_string(), AT);
        msg.apply_edit("edit-3", "helo".to_string(), AT);
        let contents: Vec<_> = msg
            .edit_history
            .as_ref()
            .unwrap()
            .iter()
            .map(|entry| entry.content.as_str())
            .collect();
        assert_eq!(contents, ["helo", "hello", "hello again", "helo"]);
        assert_eq!(msg.content, "helo");
    }

    #[test]
    fn apply_edit_keeps_original_first_within_same_second() {
        let mut msg = own_text(AT);
        msg.apply_edit("edit-1", "hello".to_string(), AT - 250);
        let history = msg.edit_history.as_ref().unwrap();
        assert_eq!(history[0].content, "helo");
        assert_eq!(history[1].content, "hello");
        assert_eq!(msg.content, "hello");
    }

    #[test]
    fn validate_own_edit_rules() {
        let msg = own_text(AT);
        assert!(validate_own_edit(&msg, "hello", AT + 30_000).is_ok());
        assert_eq!(
            validate_own_edit(&msg, "hello", AT + 120_000).unwrap_err(),
            EDIT_WINDOW_CLOSED_ERROR
        );
        assert!(validate_own_edit(&msg, "   ", AT + 1_000).is_err());

        let theirs = Message {
            mine: false,
            ..own_text(AT)
        };
        assert!(validate_own_edit(&theirs, "hello", AT + 1_000).is_err());

        let pending = Message {
            pending: true,
            ..own_text(AT)
        };
        assert!(validate_own_edit(&pending, "hello", AT + 1_000).is_err());

        let with_file = Message {
            attachments: vec![Attachment::default()],
            ..own_text(AT)
        };
        assert!(validate_own_edit(&with_file, "hello", AT + 1_000).is_ok());
        assert!(with_file.accepts_edit(None, Me, AT + 1_000));

        let poll = Message {
            rumor_kind: Some(30078),
            ..own_text(AT)
        };
        assert!(validate_own_edit(&poll, "hello", AT + 1_000).is_err());
    }
}

pub(crate) async fn persist_message_and_reconcile_edits<R: Runtime>(
    handle: &AppHandle<R>,
    chat_id: &str,
    message: &Message,
) -> Result<(), String> {
    db::save_message(handle.clone(), chat_id, message).await?;
    reconcile_message_edits(handle, chat_id, &message.id).await
}

/// Merge saved edits after intake or original persistence; absent receipt evidence stays denied.
pub(crate) async fn reconcile_message_edits<R: Runtime>(
    handle: &AppHandle<R>,
    chat_id: &str,
    message_id: &str,
) -> Result<(), String> {
    let edits = db::get_authorized_message_edits(handle, chat_id, message_id).await?;
    if edits.is_empty() {
        return Ok(());
    }
    let mut state = STATE.lock().await;
    let Some(chat) = state.get_chat_mut(chat_id) else {
        return Ok(());
    };
    let mut changed = false;
    for edit in edits {
        let edited_at = edit.timestamp_ms();
        if let Some(message) = chat.edit_target_mut(
            message_id,
            EditAuthor::of_edit(edit.mine, edit.npub.as_deref()),
            edited_at,
        ) {
            changed |= message.apply_edit(&edit.id, edit.content, edited_at);
        }
    }
    if changed {
        if let Some(message) = chat.get_message_mut(message_id) {
            message.preview_metadata = None;
            let _ = handle.emit(
                "message_update",
                serde_json::json!({
                    "old_id": message_id,
                    "message": message,
                    "chat_id": chat_id,
                }),
            );
        }
    }
    Ok(())
}

/// Shared DM/MLS edit intake. Replays retain the persisted event's first receipt.
pub(crate) async fn receive_message_edit<R: Runtime>(
    handle: &AppHandle<R>,
    chat_id: &str,
    mut event: crate::stored_event::StoredEvent,
) -> Result<(), String> {
    event.chat_id = db::get_chat_id_by_identifier(handle, chat_id)?;
    let message_id = event.reference_id.clone().ok_or("Edit target missing")?;
    db::save_event(handle, &event).await?;
    reconcile_message_edits(handle, chat_id, &message_id).await
}

#[cfg(test)]
mod edit_intake_tests {
    use super::*;
    use crate::stored_event::{event_kind, StoredEvent, StoredEventBuilder};
    use tauri::Listener;

    struct Fixture {
        app: tauri::App<tauri::test::MockRuntime>,
        peer: String,
        original: Message,
        updates: Arc<std::sync::Mutex<Vec<serde_json::Value>>>,
    }

    impl Fixture {
        async fn new(label: &str) -> Self {
            let account = format!("npub1editintake{label}account");
            let peer = format!("npub1editintake{label}peer");
            crate::account_manager::set_current_account(account.clone()).unwrap();
            crate::account_manager::close_db_connection();
            let app = tauri::test::mock_app();
            let handle = app.handle();
            let profile_dir =
                crate::account_manager::get_profile_directory(handle, &account).unwrap();
            let _ = std::fs::remove_dir_all(&profile_dir);
            let mut conn = rusqlite::Connection::open(
                crate::account_manager::get_database_path(handle, &account).unwrap(),
            )
            .unwrap();
            crate::migrations::run_migrations(&mut conn).unwrap();
            crate::account_manager::return_db_connection(conn);
            crate::set_encryption_key([19; 32]);
            let original = Message {
                id: format!("edit-intake-{label}-original"),
                content: "original".into(),
                at: 1_700_000_000_000,
                ..Default::default()
            };
            db::save_chat(handle.clone(), &crate::Chat::new_dm(peer.clone()))
                .await
                .unwrap();
            let updates = Arc::new(std::sync::Mutex::new(Vec::new()));
            let recorded = updates.clone();
            handle.listen("message_update", move |event| {
                recorded
                    .lock()
                    .unwrap()
                    .push(serde_json::from_str(event.payload()).unwrap());
            });
            Self {
                app,
                peer,
                original,
                updates,
            }
        }

        fn handle(&self) -> &AppHandle<tauri::test::MockRuntime> {
            self.app.handle()
        }

        fn edit(&self, id: &str, content: &str) -> StoredEvent {
            let mut edit = StoredEventBuilder::new()
                .id(id)
                .kind(event_kind::MESSAGE_EDIT)
                .reference_id(Some(self.original.id.clone()))
                .content(content)
                .created_at(self.original.at / 1000 + 1)
                .npub(Some(self.peer.clone()))
                .build();
            edit.chat_id = db::get_chat_id_by_identifier(self.handle(), &self.peer).unwrap();
            edit
        }

        async fn add_original_to_state(&self) {
            let mut state = STATE.lock().await;
            state.chats.retain(|c| c.id != self.peer);
            let mut chat = crate::Chat::new_dm(self.peer.clone());
            chat.messages.push(self.original.clone());
            state.chats.push(chat);
        }

        async fn current(&self) -> Message {
            STATE.lock().await.get_chat(&self.peer).unwrap().messages[0].clone()
        }

        fn update_count(&self) -> usize {
            self.updates.lock().unwrap().len()
        }

        async fn finish(&self) {
            STATE.lock().await.chats.retain(|c| c.id != self.peer);
            crate::clear_encryption_key();
            crate::account_manager::close_db_connection();
        }
    }

    #[test]
    fn repeated_edit_intake_keeps_one_version() {
        let mut message = Message {
            id: "original".into(),
            content: "original".into(),
            at: 1_700_000_000_000,
            ..Default::default()
        };
        assert!(message.apply_edit("edit-1", "fixed".into(), message.at + 1_000));
        assert!(!message.apply_edit("edit-1", "fixed".into(), message.at + 1_000));
        assert_eq!(message.edit_history.unwrap().len(), 2);
    }

    #[tokio::test]
    async fn original_persistence_reconciles_previously_received_edit() {
        // Both arrival orders: edit before the original, or while the original is only in STATE.
        for visible in [false, true] {
            let fixture = Fixture::new(if visible {
                "during-save"
            } else {
                "before-original"
            })
            .await;
            if visible {
                fixture.add_original_to_state().await;
            }
            let edit = fixture.edit("early-edit", "fixed");
            receive_message_edit(fixture.handle(), &fixture.peer, edit.clone())
                .await
                .unwrap();
            assert!(!db::saved_edit_is_authorized(fixture.handle(), &edit.id).unwrap());
            assert_eq!(fixture.update_count(), 0);
            if visible {
                assert_eq!(fixture.current().await.content, "original");
            } else {
                fixture.add_original_to_state().await;
            }
            persist_message_and_reconcile_edits(fixture.handle(), &fixture.peer, &fixture.original)
                .await
                .unwrap();
            assert!(db::saved_edit_is_authorized(fixture.handle(), &edit.id).unwrap());
            let actual = fixture.current().await;
            assert_eq!(actual.content, "fixed");
            assert_eq!(actual.edit_history.unwrap().len(), 2);
            assert_eq!(fixture.update_count(), 1);
            fixture.finish().await;
        }
    }

    #[tokio::test]
    async fn overlapping_intake_and_reconciliation_apply_each_event_once() {
        let fixture = Fixture::new("overlap").await;
        fixture.add_original_to_state().await;
        persist_message_and_reconcile_edits(fixture.handle(), &fixture.peer, &fixture.original)
            .await
            .unwrap();
        let edit = fixture.edit("shared-edit", "fixed");
        let barrier = tokio::sync::Barrier::new(3);
        let intake = || async {
            assert!(!db::event_exists(fixture.handle(), &edit.id).unwrap());
            barrier.wait().await;
            receive_message_edit(fixture.handle(), &fixture.peer, edit.clone())
                .await
                .unwrap();
        };
        let reconciliation = async {
            barrier.wait().await;
            reconcile_message_edits(fixture.handle(), &fixture.peer, &fixture.original.id)
                .await
                .unwrap();
        };
        tokio::join!(intake(), intake(), reconciliation);
        assert_eq!(fixture.current().await.edit_history.unwrap().len(), 2);
        assert_eq!(fixture.update_count(), 1);
        assert_eq!(
            db::get_related_events(fixture.handle(), &[fixture.original.id.clone()])
                .await
                .unwrap()
                .len(),
            1
        );

        // Distinct IDs at the same millisecond remain distinct, including reversion.
        for (id, content) in [("second-edit", "other"), ("third-edit", "original")] {
            let event = fixture.edit(id, content);
            receive_message_edit(fixture.handle(), &fixture.peer, event)
                .await
                .unwrap();
        }
        let actual = fixture.current().await;
        let history = actual.edit_history.unwrap();
        assert_eq!(
            history
                .iter()
                .map(|e| e.content.as_str())
                .collect::<Vec<_>>(),
            ["original", "fixed", "other", "original"]
        );
        assert_eq!(actual.content, "original");
        fixture.finish().await;
    }

    #[tokio::test]
    async fn existing_original_hydration_reconciles_stored_edits() {
        let fixture = Fixture::new("hydration").await;
        db::save_message(fixture.handle().clone(), &fixture.peer, &fixture.original)
            .await
            .unwrap();
        let edit = fixture.edit("hydrated-edit", "fixed");
        receive_message_edit(fixture.handle(), &fixture.peer, edit)
            .await
            .unwrap();
        assert_eq!(fixture.update_count(), 0);
        fixture.add_original_to_state().await;
        reconcile_message_edits(fixture.handle(), &fixture.peer, &fixture.original.id)
            .await
            .unwrap();
        assert_eq!(fixture.current().await.content, "fixed");
        assert_eq!(fixture.current().await.edit_history.unwrap().len(), 2);
        assert_eq!(fixture.update_count(), 1);
        fixture.finish().await;
    }

    #[tokio::test]
    async fn materialized_history_keeps_identity_and_replay_receipt() {
        let fixture = Fixture::new("materialized").await;
        fixture.add_original_to_state().await;
        persist_message_and_reconcile_edits(fixture.handle(), &fixture.peer, &fixture.original)
            .await
            .unwrap();
        let mut edit = fixture.edit("materialized-edit", "fixed");
        let receipt = edit.received_at;
        receive_message_edit(fixture.handle(), &fixture.peer, edit.clone())
            .await
            .unwrap();
        let chat_id = edit.chat_id;
        let loaded = db::get_message_views(fixture.handle(), chat_id, 10, 0, None)
            .await
            .unwrap();
        let history = loaded[0].edit_history.as_ref().unwrap();
        assert_eq!(history[0].event_id, fixture.original.id);
        assert_eq!(history[1].event_id, edit.id);
        assert!(serde_json::to_value(&loaded[0]).unwrap()["edit_history"][1]
            .get("event_id")
            .is_none());
        STATE
            .lock()
            .await
            .get_chat_mut(&fixture.peer)
            .unwrap()
            .messages = loaded;
        edit.received_at += 120_000;
        receive_message_edit(fixture.handle(), &fixture.peer, edit)
            .await
            .unwrap();
        assert_eq!(fixture.current().await.edit_history.unwrap().len(), 2);
        assert_eq!(fixture.update_count(), 1);
        let saved = db::get_related_events(fixture.handle(), &[fixture.original.id.clone()])
            .await
            .unwrap();
        assert_eq!(saved[0].received_at, receipt);
        fixture.finish().await;
    }

    #[tokio::test]
    async fn invalid_saved_edits_and_replays_never_update_live_state_or_emit() {
        for case in [
            "author",
            "late",
            "missing-receipt",
            "missing-edit-receipt",
            "legacy",
        ] {
            let fixture = Fixture::new(case).await;
            fixture.add_original_to_state().await;
            persist_message_and_reconcile_edits(fixture.handle(), &fixture.peer, &fixture.original)
                .await
                .unwrap();
            let conn = crate::account_manager::get_db_connection(fixture.handle()).unwrap();
            let receipt: i64 = conn
                .query_row(
                    "SELECT received_at FROM events WHERE id = ?1",
                    [&fixture.original.id],
                    |row| row.get(0),
                )
                .unwrap();
            if case == "missing-receipt" {
                conn.execute(
                    "UPDATE events SET received_at = 0 WHERE id = ?1",
                    [&fixture.original.id],
                )
                .unwrap();
            }
            if case == "legacy" {
                conn.execute("INSERT INTO messages (id, chat_id, content_encrypted, at, mine, attachments, reactions, replied_to)
                    VALUES (?1, ?2, '', ?3, 0, '[]', '[]', '')",
                    rusqlite::params![fixture.original.id, db::get_chat_id_by_identifier(fixture.handle(), &fixture.peer).unwrap(), fixture.original.at as i64]).unwrap();
            }
            crate::account_manager::return_db_connection(conn);
            let mut edit = fixture.edit("rejected-edit", "rejected");
            edit.received_at = receipt as u64 + if case == "late" { 60_001 } else { 1_000 };
            if case == "author" {
                edit.npub = Some("npub1mallory".into());
            }
            if case == "missing-edit-receipt" {
                edit.received_at = 0;
            }
            // The late case is signed only one second after the original: backdating cannot extend receipt time.
            receive_message_edit(fixture.handle(), &fixture.peer, edit.clone())
                .await
                .unwrap();
            edit.received_at = receipt as u64 + 1;
            receive_message_edit(fixture.handle(), &fixture.peer, edit)
                .await
                .unwrap();
            reconcile_message_edits(fixture.handle(), &fixture.peer, &fixture.original.id)
                .await
                .unwrap();
            assert_eq!(fixture.current().await, fixture.original, "{case}");
            assert_eq!(fixture.update_count(), 0, "{case}");
            fixture.finish().await;
        }
    }
}

/// A single entry in a message's edit history
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, PartialEq)]
pub struct EditEntry {
    /// Internal identity survives DB materialization without changing the frontend payload.
    #[serde(skip)]
    pub event_id: String,
    /// The content at this point in history
    pub content: String,
    /// When this version was created (Unix ms)
    pub edited_at: u64,
}

/// Helper function to mark message as failed and update frontend
async fn mark_message_failed(pending_id: Arc<String>, receiver: &str) {
    // Find the message in chats and mark it as failed
    let mut state = STATE.lock().await;

    // Search through all chats to find the message with this pending ID
    for chat in &mut state.chats {
        if chat.has_participant(receiver) {
            if let Some(message) = chat.messages.iter_mut().find(|m| m.id == *pending_id) {
                // Mark the message as failed
                message.failed = true;
                message.pending = false;

                // Update the frontend
                let handle = TAURI_APP.get().unwrap();
                handle
                    .emit(
                        "message_update",
                        serde_json::json!({
                            "old_id": pending_id.as_ref(),
                            "message": message,
                            "chat_id": receiver
                        }),
                    )
                    .unwrap();

                // Save the failed message to our DB
                let message_to_save = message.clone();
                drop(state); // Release lock before async DB operation
                let _ = crate::db::save_message(handle.clone(), receiver, &message_to_save).await;
                break;
            }
        }
    }
}

/// Optional kind-15 `caption` tag. The rumor content stays the blob URL.
fn with_caption_tag(rumor: EventBuilder, caption: &str) -> EventBuilder {
    if caption.trim().is_empty() {
        rumor
    } else {
        rumor.tag(nostr_tags::custom_tag("caption", [caption]))
    }
}

fn group_virtual_bucket(is_group_chat: bool, raw: Option<&str>) -> Option<String> {
    if !is_group_chat {
        return None;
    }
    raw.map(str::trim)
        .filter(|s| matches!(*s, "announcements" | "inbox" | "polls" | "join_requests"))
        .map(str::to_string)
}

fn with_pacto_bucket_tag(rumor: EventBuilder, bucket: Option<&str>) -> EventBuilder {
    match bucket {
        Some(vb) => rumor.tag(nostr_tags::custom_tag("pacto_bucket", [vb])),
        None => rumor,
    }
}

#[tauri::command]
pub async fn message(
    receiver: String,
    content: String,
    replied_to: String,
    file: Option<AttachmentFile>,
    virtual_bucket: Option<String>,
) -> Result<bool, String> {
    crate::session::heartbeat();
    let handle = TAURI_APP.get().ok_or("App handle not available")?;
    crate::migration::require_key_derivation_version_2_on_handle(handle)?;
    // Immediately add the message to our state as "Pending" with an ID derived from the current nanosecond, we'll update it as either Sent (non-pending) or Failed in the future
    let current_time = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap();
    // Create persistent pending_id that will live for the entire function
    let pending_id = Arc::new(String::from("pending-") + &current_time.as_nanos().to_string());
    // Grab our pubkey first (needed for MLS group sender npub on optimistic UI + roster ingest)
    let client = get_nostr_client().expect("Nostr client not initialized");
    let signer = client.signer().await.unwrap();
    let my_public_key = signer.get_public_key().await.unwrap();
    let my_npub_for_msg = my_public_key.to_bech32().ok();

    // Detect if this is a group chat or DM
    // First check if a chat already exists and use its type
    // Otherwise, check if receiver is a valid bech32 npub (DM) or not (group)
    let is_group_chat = {
        let state = STATE.lock().await;
        if let Some(chat) = state.get_chat(&receiver) {
            // Chat exists, use its type
            chat.is_mls_group()
        } else {
            // Chat doesn't exist, detect by receiver format
            // If it's a valid npub (starts with "npub1"), it's a DM
            // Otherwise it's a group_id
            !receiver.starts_with("npub1")
        }
    };

    // Resolve the replied-to message so the sender and receivers can render a
    // reply preview without waiting for a DB round-trip. This in-memory
    // lookup is a fast path only; a DB-backed fallback runs below once `msg`
    // exists, covering messages that were never pushed into this backend's
    // in-memory `STATE.chats` (e.g. loaded into the frontend via pagination).
    let reply_context = if replied_to.is_empty() {
        None
    } else {
        let state = STATE.lock().await;
        state
            .chats
            .iter()
            .find(|chat| chat.id() == &receiver || chat.has_participant(&receiver))
            .and_then(|chat| chat.messages.iter().find(|m| m.id == replied_to))
            .map(|original| {
                let content = if original.content.is_empty() {
                    None
                } else {
                    Some(original.content.clone())
                };
                let npub = if is_group_chat {
                    original.npub.clone()
                } else if original.mine {
                    my_npub_for_msg.clone()
                } else {
                    Some(receiver.clone())
                };
                (content, npub, Some(!original.attachments.is_empty()))
            })
    };

    let mut msg = Message {
        id: pending_id.as_ref().clone(),
        content,
        replied_to,
        replied_to_content: reply_context.as_ref().and_then(|(c, _, _)| c.clone()),
        replied_to_npub: reply_context.as_ref().and_then(|(_, n, _)| n.clone()),
        replied_to_has_attachment: reply_context.as_ref().and_then(|(_, _, a)| *a),
        preview_metadata: None,
        at: current_time.as_millis() as u64,
        attachments: Vec::new(),
        reactions: Vec::new(),
        pending: true,
        failed: false,
        mine: true,
        npub: if is_group_chat {
            my_npub_for_msg.clone()
        } else {
            None
        },
        wrapper_event_id: None, // Will be set when message is sent
        edited: false,
        edit_history: None,
        rumor_kind: None,
        virtual_bucket: group_virtual_bucket(is_group_chat, virtual_bucket.as_deref()),
    };

    // The in-memory lookup above only sees messages already present in this
    // backend's live `STATE.chats`; the original message may only have been
    // loaded into the frontend via pagination/history without ever being
    // pushed into that in-memory vec. Fall back to the same DB-backed lookup
    // the receive paths use (`db::populate_reply_context`) so the sender's
    // own optimistic echo always gets a real reply preview instead of
    // silently staying empty.
    if reply_context.is_none() && !msg.replied_to.is_empty() {
        let _ = db::populate_reply_context(handle, &mut msg).await;
    }

    // Add message to appropriate chat type
    {
        let mut state = STATE.lock().await;
        if is_group_chat {
            // For groups, create or get the MLS group chat
            state.create_or_get_mls_group_chat(&receiver, vec![]);
            state.add_message_to_chat(&receiver, msg.clone());
        } else {
            // For DMs, use the existing participant-based method
            state.add_message_to_participant(&receiver, msg.clone());
        }
    }

    // For DMs, convert the Bech32 String to a PublicKey
    // For groups, we'll handle it differently below
    let receiver_pubkey = if !is_group_chat {
        PublicKey::from_bech32(receiver.clone().as_str())
            .map_err(|e| format!("Invalid npub: {}", e))?
    } else {
        // For groups, we don't need a receiver_pubkey for the rumor
        // We'll use a placeholder that won't be used
        my_public_key
    };

    // Prepare the rumor
    let had_attachment = file.is_some();
    let mut rumor = if !had_attachment {
        // Send the text message to our frontend with appropriate event
        if is_group_chat {
            handle
                .emit(
                    "mls_message_new",
                    serde_json::json!({
                        "group_id": &receiver,
                        "message": &msg
                    }),
                )
                .unwrap();
            db::apply_mls_virtual_bucket_side_effects(
                &handle,
                &receiver,
                msg.virtual_bucket.as_deref(),
                &msg.content,
                msg.npub.as_deref(),
            );
        } else {
            handle
                .emit(
                    "message_new",
                    serde_json::json!({
                        "message": &msg,
                        "chat_id": &receiver
                    }),
                )
                .unwrap();
        }

        // Text Message
        if !is_group_chat {
            EventBuilder::private_msg_rumor(receiver_pubkey, msg.content)
        } else {
            // For MLS groups, create a basic rumor without p-tag
            EventBuilder::new(Kind::from_u16(14), msg.content)
        }
    } else {
        let mut attached_file = file.unwrap();

        // Sniff the real MIME type from the file bytes so the `file-type` tag the
        // recipient reads is correct even when the declared extension is missing or
        // wrong. This stays inside the encrypted rumor; the upload itself declares
        // `application/octet-stream`, which is what the ciphertext actually is.
        // See `docs/messaging/ATTACHMENTS.md`.
        let (sniffed_ext, mime_type) =
            util::sniff_extension_and_mime(&attached_file.bytes, &attached_file.extension);
        attached_file.extension = sniffed_ext;

        // Calculate the file hash first (before encryption)
        let file_hash = calculate_file_hash(&attached_file.bytes);

        // The SHA-256 hash of an empty file - we should never reuse this
        const EMPTY_FILE_HASH: &str =
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

        // Check for existing attachment with same hash across all profiles BEFORE encrypting
        // BUT: Never reuse empty file hashes - always force a new upload
        let existing_attachment = if file_hash == EMPTY_FILE_HASH {
            None
        } else {
            let mut found_attachment: Option<(String, Attachment)> = None;

            // First, search through in-memory state (fastest check)
            {
                let state = STATE.lock().await;
                for chat in &state.chats {
                    for message in &chat.messages {
                        for attachment in &message.attachments {
                            if attachment.id == file_hash && !attachment.url.is_empty() {
                                // Found a matching attachment with a valid URL
                                // For DMs, use first participant; for groups, use chat ID
                                let chat_identifier =
                                    if let Some(participant_id) = chat.participants.first() {
                                        participant_id.clone()
                                    } else {
                                        // Group chat - use the chat ID itself
                                        chat.id.clone()
                                    };
                                found_attachment = Some((chat_identifier, attachment.clone()));
                                break;
                            }
                        }
                        if found_attachment.is_some() {
                            break;
                        }
                    }
                    if found_attachment.is_some() {
                        break;
                    }
                }
            }

            // Fallback: check database index if not found in memory (covers all stored attachments)
            if found_attachment.is_none() {
                if let Ok(index) = db::build_file_hash_index(handle).await {
                    if let Some(attachment_ref) = index.get(&file_hash) {
                        // Found in database index - convert AttachmentRef to Attachment
                        found_attachment = Some((
                            attachment_ref.chat_id.clone(),
                            Attachment {
                                id: attachment_ref.hash.clone(),
                                url: attachment_ref.url.clone(),
                                key: attachment_ref.key.clone(),
                                nonce: attachment_ref.nonce.clone(),
                                extension: attachment_ref.extension.clone(),
                                size: attachment_ref.size,
                                path: String::new(),
                                img_meta: None,
                                downloading: false,
                                downloaded: false,
                                webxdc_topic: None, // Not stored in attachment index
                                file_name: None,
                            },
                        ));
                    }
                }
            }

            found_attachment
        };

        // Determine if we need to encrypt based on whether we'll reuse an existing attachment
        let will_reuse_existing = if let Some((_, ref existing)) = existing_attachment {
            // Check if URL contains empty hash - never reuse those
            const EMPTY_FILE_HASH: &str =
                "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
            if existing.url.contains(EMPTY_FILE_HASH) {
                false
            } else {
                // Check if URL is live
                match net::check_url_live(&existing.url).await {
                    Ok(is_live) => is_live,
                    Err(_) => false,
                }
            }
        } else {
            false
        };

        // Only encrypt if we won't reuse an existing attachment
        let (params, enc_file) = if will_reuse_existing {
            // Skip encryption for duplicate files - we'll reuse existing encryption params
            (
                crypto::EncryptionParams {
                    key: String::new(),
                    nonce: String::new(),
                },
                Vec::new(),
            )
        } else {
            // Encrypt the attachment - either it's new or the existing URL is dead
            let params = crypto::generate_encryption_params();
            let enc_file = crypto::encrypt_data(attached_file.bytes.as_slice(), &params).unwrap();
            (params, enc_file)
        };

        // Update the attachment in-state
        {
            // Use a clone of the Arc for this block
            let pending_id_clone = Arc::clone(&pending_id);

            // Retrieve the Pending Message
            let mut state = STATE.lock().await;
            let message = state
                .chats
                .iter_mut()
                .find(|chat| {
                    // For DMs, check if receiver is a participant
                    // For MLS groups, check if receiver matches the chat ID
                    chat.id() == &receiver || chat.has_participant(&receiver)
                })
                .and_then(|chat| chat.messages.iter_mut().find(|m| m.id == *pending_id_clone))
                .unwrap();

            // Choose the appropriate base directory based on platform
            let base_directory = if cfg!(target_os = "ios") {
                tauri::path::BaseDirectory::Document
            } else {
                tauri::path::BaseDirectory::Download
            };

            // Resolve the directory path using the determined base directory
            let dir = handle.path().resolve("pacto", base_directory).unwrap();

            // Store the hash-based file name on-disk for future reference
            let hash_file_path = dir.join(format!("{}.{}", &file_hash, &attached_file.extension));

            // Create the pacto directory if it doesn't exist
            std::fs::create_dir_all(&dir).unwrap();

            // Save the hash-named file
            std::fs::write(&hash_file_path, &attached_file.bytes).unwrap();

            // Determine encryption params and file size based on whether we found an existing attachment
            let (attachment_key, attachment_nonce, file_size) =
                if let Some((_, ref existing)) = existing_attachment {
                    // Reuse existing encryption params
                    (existing.key.clone(), existing.nonce.clone(), existing.size)
                } else {
                    // Use new encryption params and encrypted file size
                    (
                        params.key.clone(),
                        params.nonce.clone(),
                        enc_file.len() as u64,
                    )
                };

            // Add the Attachment in-state (with our local path, to prevent re-downloading it accidentally from server)
            message.attachments.push(Attachment {
                // Use SHA256 hash as the ID
                id: file_hash.clone(),
                key: attachment_key,
                nonce: attachment_nonce,
                extension: attached_file.extension.clone(),
                url: String::new(),
                path: hash_file_path.to_string_lossy().to_string(),
                size: file_size,
                img_meta: attached_file.img_meta.clone(),
                downloading: false,
                downloaded: true,
                webxdc_topic: None,
                file_name: attached_file.file_name.clone(),
            });

            // Send the pending file upload to our frontend with appropriate event
            // This provides immediate UI feedback for the sender
            if is_group_chat {
                handle
                    .emit(
                        "mls_message_new",
                        serde_json::json!({
                            "group_id": &receiver,
                            "message": &message
                        }),
                    )
                    .unwrap();
            } else {
                handle
                    .emit(
                        "message_new",
                        serde_json::json!({
                            "message": &message,
                            "chat_id": &receiver
                        }),
                    )
                    .unwrap();
            }
        }

        // MIME type was already sniffed from the file bytes at the start of the
        // attachment branch and is reused below for the file-type tag and upload.

        // Check if we found an existing attachment with the same hash
        let mut should_upload = true;
        let attachment_rumor =
            if let Some((_found_profile_id, existing_attachment)) = existing_attachment {
                // Never reuse URLs with the empty file hash
                const EMPTY_FILE_HASH: &str =
                    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
                let is_empty_hash = existing_attachment.url.contains(EMPTY_FILE_HASH);

                // Verify the URL is still live before reusing (but skip if it's an empty hash)
                let url_is_live = if is_empty_hash {
                    false
                } else {
                    match net::check_url_live(&existing_attachment.url).await {
                        Ok(is_live) => is_live,
                        Err(_) => false, // Treat errors as dead URL
                    }
                };

                if url_is_live {
                    should_upload = false;

                    // Update our pending message with the existing URL
                    {
                        let pending_id_for_update = Arc::clone(&pending_id);
                        let mut state = STATE.lock().await;
                        let message = state
                            .chats
                            .iter_mut()
                            .find(|chat| chat.id() == &receiver || chat.has_participant(&receiver))
                            .and_then(|chat| {
                                chat.messages
                                    .iter_mut()
                                    .find(|m| m.id == *pending_id_for_update)
                            })
                            .unwrap();
                        if let Some(attachment) = message.attachments.last_mut() {
                            attachment.url = existing_attachment.url.clone();
                        }
                    }

                    // Create the attachment rumor with the existing URL
                    let mut attachment_rumor =
                        EventBuilder::new(Kind::from_u16(15), existing_attachment.url);

                    // Only add p-tag for DMs, not for MLS groups
                    if !is_group_chat {
                        attachment_rumor = attachment_rumor.tag(Tag::public_key(receiver_pubkey));
                    }

                    // Append decryption keys and file metadata (using existing attachment's params)
                    attachment_rumor = attachment_rumor
                        .tag(nostr_tags::custom_tag("file-type", [mime_type.as_str()]))
                        .tag(nostr_tags::custom_tag(
                            "size",
                            [existing_attachment.size.to_string()],
                        ))
                        .tag(nostr_tags::custom_tag("encryption-algorithm", ["aes-gcm"]))
                        .tag(nostr_tags::custom_tag(
                            "decryption-key",
                            [existing_attachment.key.as_str()],
                        ))
                        .tag(nostr_tags::custom_tag(
                            "decryption-nonce",
                            [existing_attachment.nonce.as_str()],
                        ))
                        .tag(nostr_tags::custom_tag("ox", [file_hash.clone()]));
                    // Carry the sender's original file name inside the encrypted rumor.
                    if let Some(name) = attached_file
                        .file_name
                        .as_ref()
                        .filter(|n| !n.trim().is_empty())
                    {
                        attachment_rumor = attachment_rumor
                            .tag(nostr_tags::custom_tag("filename", [name.as_str()]));
                    }

                    // Append image metadata if available
                    if let Some(ref img_meta) = attached_file.img_meta {
                        attachment_rumor = attachment_rumor
                            .tag(nostr_tags::custom_tag("blurhash", [&img_meta.blurhash]))
                            .tag(nostr_tags::custom_tag(
                                "dim",
                                [format!("{}x{}", img_meta.width, img_meta.height)],
                            ));
                    }

                    with_caption_tag(attachment_rumor, &msg.content)
                } else {
                    // URL is dead, need to upload
                    should_upload = true;
                    EventBuilder::new(Kind::from_u16(15), String::new()) // Placeholder
                }
            } else {
                // No existing attachment found
                EventBuilder::new(Kind::from_u16(15), String::new()) // Placeholder
            };

        // Final attachment rumor - either reused or newly uploaded
        let final_attachment_rumor = if should_upload {
            // Upload the file to the server
            let client = get_nostr_client().expect("Nostr client not initialized");
            let signer = client.signer().await.unwrap();
            let servers = crate::get_blossom_blob_servers();
            let file_size = enc_file.len();
            // Clone the Arc outside the closure for use inside a seperate-threaded progress callback
            let pending_id_for_callback = Arc::clone(&pending_id);
            // Create a progress callback for file uploads
            let progress_callback: crate::blossom::ProgressCallback =
                std::sync::Arc::new(move |percentage, _bytes| {
                    if let Some(pct) = percentage {
                        handle
                            .emit(
                                "attachment_upload_progress",
                                serde_json::json!({
                                    "id": pending_id_for_callback.as_ref(),
                                    "progress": pct
                                }),
                            )
                            .unwrap();
                    }
                    Ok(())
                });

            // Upload the ciphertext with progress, retries, and server failover.
            // The blob is opaque, so it is declared as such: the true media type
            // travels only in the encrypted `file-type` tag.
            match crate::blossom::upload_blob_with_progress_and_failover(
                signer.clone(),
                servers,
                enc_file,
                Some("application/octet-stream"),
                progress_callback,
                Some(3),
                Some(std::time::Duration::from_secs(2)),
            )
            .await
            {
                Ok(url) => {
                    // Update our pending message with the uploaded URL
                    {
                        let pending_id_for_url_update = Arc::clone(&pending_id);
                        let mut state = STATE.lock().await;
                        let message = state
                            .chats
                            .iter_mut()
                            .find(|chat| chat.id() == &receiver || chat.has_participant(&receiver))
                            .and_then(|chat| {
                                chat.messages
                                    .iter_mut()
                                    .find(|m| m.id == *pending_id_for_url_update)
                            })
                            .unwrap();
                        if let Some(attachment) = message.attachments.last_mut() {
                            attachment.url = url.clone();
                        }
                    }

                    // Create the attachment rumor
                    let mut attachment_rumor = EventBuilder::new(Kind::from_u16(15), url);

                    // Only add p-tag for DMs, not for MLS groups
                    if !is_group_chat {
                        attachment_rumor = attachment_rumor.tag(Tag::public_key(receiver_pubkey));
                    }

                    // Append decryption keys and file metadata
                    attachment_rumor = attachment_rumor
                        .tag(nostr_tags::custom_tag("file-type", [mime_type.as_str()]))
                        .tag(nostr_tags::custom_tag("size", [file_size.to_string()]))
                        .tag(nostr_tags::custom_tag("encryption-algorithm", ["aes-gcm"]))
                        .tag(nostr_tags::custom_tag(
                            "decryption-key",
                            [params.key.as_str()],
                        ))
                        .tag(nostr_tags::custom_tag(
                            "decryption-nonce",
                            [params.nonce.as_str()],
                        ))
                        .tag(nostr_tags::custom_tag("ox", [file_hash.clone()]));
                    // Carry the sender's original file name inside the encrypted rumor.
                    if let Some(name) = attached_file
                        .file_name
                        .as_ref()
                        .filter(|n| !n.trim().is_empty())
                    {
                        attachment_rumor = attachment_rumor
                            .tag(nostr_tags::custom_tag("filename", [name.as_str()]));
                    }

                    // Append image metadata if available
                    if let Some(ref img_meta) = attached_file.img_meta {
                        attachment_rumor = attachment_rumor
                            .tag(nostr_tags::custom_tag("blurhash", [&img_meta.blurhash]))
                            .tag(nostr_tags::custom_tag(
                                "dim",
                                [format!("{}x{}", img_meta.width, img_meta.height)],
                            ));
                    }
                    with_caption_tag(attachment_rumor, &msg.content)
                }
                Err(e) => {
                    // The file upload failed: so we mark the message as failed and notify of an error
                    mark_message_failed(Arc::clone(&pending_id), &receiver).await;
                    // Return the error
                    eprintln!("[Blossom Error] Upload failed: {}", e);
                    return Err(format!("Failed to upload file: {}", e));
                }
            }
        } else {
            // We already have a valid attachment_rumor from the reuse logic
            attachment_rumor
        };

        // Return the final attachment rumor as the main rumor
        final_attachment_rumor
    };

    // If a reply reference is included, add the tag
    if !msg.replied_to.is_empty() {
        rumor = rumor.tag(nostr_tags::e_tag([
            msg.replied_to,
            String::from(""),
            String::from("reply"),
        ]));
    }

    // Get fresh timestamp with milliseconds right before giftwrapping
    let final_time = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap();
    let milliseconds = final_time.as_millis() % 1000;

    // Add millisecond precision tag for accurate message ordering
    rumor = rumor.tag(nostr_tags::custom_tag("ms", [milliseconds.to_string()]));
    rumor = with_pacto_bucket_tag(rumor, msg.virtual_bucket.as_deref());

    // Build the rumor with our key (unsigned)
    let built_rumor = rumor.build(my_public_key);
    let rumor_id = built_rumor.id.unwrap();

    // Route to appropriate protocol handler
    if is_group_chat {
        // MLS Group Chat - send through MLS engine
        // Note: send_mls_message handles all state management internally:
        // - Uses the pending message we created above (via pending_id)
        // - Updates message ID when processed
        // - Marks as success/failure after network confirmation
        // - Saves to database
        match crate::mls::send_mls_message(
            &receiver,
            built_rumor.clone(),
            Some(pending_id.to_string()),
        )
        .await
        {
            Ok(_) => return Ok(true),
            Err(e) => {
                eprintln!("Failed to send MLS message: {:?}", e);
                return Ok(false);
            }
        }
    } else {
        // DM - use NIP-17 giftwrap; success requires at least one trusted ACK.
        let output = match gift_wrap_dm_to_trusted_with_retry(
            &client,
            &receiver_pubkey,
            built_rumor.clone(),
        )
        .await
        {
            Ok(output) => output,
            Err(e) => {
                eprintln!("Failed to send message: {}", e);
                mark_message_failed(Arc::clone(&pending_id), &receiver).await;
                return Ok(false);
            }
        };
        let wrapper_id = output.id().to_hex();

        // Immediately update frontend and save to DB
        // This provides faster visual feedback without waiting for the self-send
        {
            let pending_id_for_early_update = Arc::clone(&pending_id);
            let mut state = STATE.lock().await;
            if let Some(chat) = state
                .chats
                .iter_mut()
                .find(|chat| chat.id() == &receiver || chat.has_participant(&receiver))
            {
                // Update the message in-place and capture a clone for the backfill.
                let original = chat
                    .messages
                    .iter_mut()
                    .find(|m| m.id == *pending_id_for_early_update)
                    .map(|msg| {
                        msg.id = rumor_id.to_hex();
                        msg.pending = false;
                        msg.wrapper_event_id = Some(wrapper_id);
                        msg.clone()
                    });

                if let Some(original) = original {
                    // Backfill reply context for any messages that arrived before
                    // this outbound message was persisted under its real rumor id.
                    // The bot can reply faster than we receive the relay's publish ack,
                    // so its reply may already be in state with empty context.
                    let updated_replies = chat.update_replies_to_message(&original, true);

                    // Emit update to frontend for immediate visual feedback
                    let handle = TAURI_APP.get().unwrap();
                    let _ = handle.emit(
                        "message_update",
                        serde_json::json!({
                            "old_id": pending_id_for_early_update.as_ref(),
                            "message": &original,
                            "chat_id": &receiver
                        }),
                    );

                    // Also emit updates for replies whose context was backfilled
                    for reply in updated_replies {
                        let reply_id = reply.id.clone();
                        let _ = handle.emit(
                            "message_update",
                            serde_json::json!({
                                "old_id": reply_id,
                                "message": reply,
                                "chat_id": &receiver
                            }),
                        );
                    }

                    // Save to DB immediately (don't wait for self-send)
                    let chat_to_save = chat.clone();
                    drop(state); // Release lock before async DB operations

                    let _ = save_chat(handle.clone(), &chat_to_save).await;
                    let _ = persist_message_and_reconcile_edits(handle, &receiver, &original).await;
                }
            }
        }

        // Self-wrap for multi-device recovery (best-effort; peer send already succeeded).
        let _ = gift_wrap_dm_to_trusted(&client, &my_public_key, built_rumor).await;

        Ok(true)
    }
}

/// Sends a picked Klipy GIF as a lightweight, unencrypted attachment carrying
/// the provider URL byte-identical — Klipy's terms forbid re-hosting, so
/// there is no upload and nothing to encrypt. `key`/`nonce` are left empty,
/// which marks this as a "remote plaintext" attachment to the receive path
/// (`rumor::process_file_attachment`) and to the frontend. `url` is checked
/// against Klipy's CDN allowlist right here — the same predicate
/// `klipy::klipy_fetch_media` enforces on the receive side — not merely
/// downstream by the picker or the frontend fetch wrapper.
///
/// Deliberately standalone rather than routed through `message()`: that
/// function's attachment branch always encrypts and uploads real bytes,
/// which is exactly what Klipy's terms forbid here. Mirrors `message()`'s
/// pending-state and giftwrap/MLS send flow for a single attachment message.
#[tauri::command]
pub async fn klipy_gif_message(
    receiver: String,
    url: String,
    slug: String,
    replied_to: String,
    content: String,
    virtual_bucket: Option<String>,
) -> Result<bool, String> {
    crate::session::heartbeat();
    let handle = TAURI_APP.get().ok_or("App handle not available")?;
    crate::migration::require_key_derivation_version_2_on_handle(handle)?;

    if !crate::klipy::is_klipy_media_url(&url) {
        return Err("Refusing to send: not a Klipy media URL".to_string());
    }
    let caption = content.trim().to_string();

    let current_time = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap();
    let pending_id = Arc::new(String::from("pending-") + &current_time.as_nanos().to_string());

    let client = get_nostr_client().expect("Nostr client not initialized");
    let signer = client.signer().await.map_err(|e| e.to_string())?;
    let my_public_key = signer.get_public_key().await.map_err(|e| e.to_string())?;
    let my_npub_for_msg = my_public_key.to_bech32().ok();

    let is_group_chat = {
        let state = STATE.lock().await;
        if let Some(chat) = state.get_chat(&receiver) {
            chat.is_mls_group()
        } else {
            !receiver.starts_with("npub1")
        }
    };

    let attachment = Attachment {
        id: slug.clone(),
        extension: "gif".to_string(),
        url: url.clone(),
        downloaded: false,
        ..Attachment::default()
    };

    let mut msg = Message {
        id: pending_id.as_ref().clone(),
        content: caption.clone(),
        replied_to: replied_to.clone(),
        at: current_time.as_millis() as u64,
        attachments: vec![attachment],
        pending: true,
        mine: true,
        npub: if is_group_chat {
            my_npub_for_msg.clone()
        } else {
            None
        },
        virtual_bucket: group_virtual_bucket(is_group_chat, virtual_bucket.as_deref()),
        ..Message::default()
    };

    if !msg.replied_to.is_empty() {
        let _ = db::populate_reply_context(handle, &mut msg).await;
    }

    {
        let mut state = STATE.lock().await;
        if is_group_chat {
            state.create_or_get_mls_group_chat(&receiver, vec![]);
            state.add_message_to_chat(&receiver, msg.clone());
        } else {
            state.add_message_to_participant(&receiver, msg.clone());
        }
    }

    let receiver_pubkey = if !is_group_chat {
        PublicKey::from_bech32(receiver.as_str()).map_err(|e| format!("Invalid npub: {}", e))?
    } else {
        my_public_key
    };

    let mut rumor = EventBuilder::new(Kind::from_u16(15), url);
    if !is_group_chat {
        rumor = rumor.tag(Tag::public_key(receiver_pubkey));
    }
    rumor = rumor
        .tag(nostr_tags::custom_tag("file-type", ["image/gif"]))
        .tag(nostr_tags::custom_tag("size", ["0"]))
        .tag(nostr_tags::custom_tag("decryption-key", [""]))
        .tag(nostr_tags::custom_tag("decryption-nonce", [""]))
        .tag(nostr_tags::custom_tag("ox", [slug.as_str()]));
    rumor = with_caption_tag(rumor, &caption);

    if !replied_to.is_empty() {
        rumor = rumor.tag(nostr_tags::e_tag([
            replied_to,
            String::from(""),
            String::from("reply"),
        ]));
    }

    let ms_time = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap();
    rumor = rumor.tag(nostr_tags::custom_tag(
        "ms",
        [(ms_time.as_millis() % 1000).to_string()],
    ));
    rumor = with_pacto_bucket_tag(rumor, msg.virtual_bucket.as_deref());

    let built_rumor = rumor.build(my_public_key);
    let rumor_id = built_rumor.id.unwrap();

    if is_group_chat {
        // `send_mls_message` handles all state management internally (message
        // ID update, success/failure marking, DB save), same as `message()`.
        return match crate::mls::send_mls_message(
            &receiver,
            built_rumor,
            Some(pending_id.to_string()),
        )
        .await
        {
            Ok(_) => Ok(true),
            Err(e) => {
                eprintln!("Failed to send Klipy GIF via MLS: {:?}", e);
                Ok(false)
            }
        };
    }

    // DM: NIP-17 giftwrap with retry, mirroring `message()`.
    let wrapper_id_hex =
        match gift_wrap_dm_to_trusted_with_retry(&client, &receiver_pubkey, built_rumor.clone())
            .await
        {
            Ok(output) => output.id().to_hex(),
            Err(e) => {
                eprintln!("Failed to send Klipy GIF: {}", e);
                mark_message_failed(Arc::clone(&pending_id), &receiver).await;
                return Ok(false);
            }
        };

    // Update the pending message in place, persist, and notify the frontend.
    {
        let mut state = STATE.lock().await;
        if let Some(chat) = state
            .chats
            .iter_mut()
            .find(|chat| chat.id() == &receiver || chat.has_participant(&receiver))
        {
            let updated = chat
                .messages
                .iter_mut()
                .find(|m| m.id == *pending_id)
                .map(|message| {
                    message.id = rumor_id.to_hex();
                    message.pending = false;
                    message.wrapper_event_id = Some(wrapper_id_hex.clone());
                    message.clone()
                });
            if let Some(updated) = updated {
                let chat_to_save = chat.clone();
                drop(state);
                let _ = save_chat(handle.clone(), &chat_to_save).await;
                let _ = db::save_message(handle.clone(), &receiver, &updated).await;
                let _ = handle.emit(
                    "message_update",
                    serde_json::json!({
                        "old_id": pending_id.as_ref(),
                        "message": &updated,
                        "chat_id": &receiver
                    }),
                );
            }
        }
    }

    // Self-wrap for multi-device recovery (best-effort; peer send already succeeded).
    let _ = gift_wrap_dm_to_trusted(&client, &my_public_key, built_rumor).await;

    Ok(true)
}

#[tauri::command]
pub async fn paste_message<R: Runtime>(
    handle: AppHandle<R>,
    receiver: String,
    replied_to: String,
    transparent: bool,
) -> Result<bool, String> {
    crate::session::heartbeat();
    // Platform-specific clipboard reading
    #[cfg(target_os = "android")]
    let img = {
        use crate::android::clipboard::read_image_from_clipboard;
        read_image_from_clipboard()?
    };

    #[cfg(not(target_os = "android"))]
    let img = {
        let tauri_img = handle
            .clipboard()
            .read_image()
            .map_err(|e| format!("Failed to read clipboard: {:?}", e))?;

        // Get RGBA data - this returns &[u8], not a Result
        let rgba_data = tauri_img.rgba();

        // Convert to ImageBuffer
        ImageBuffer::<Rgba<u8>, Vec<u8>>::from_raw(
            tauri_img.width(),
            tauri_img.height(),
            rgba_data.to_vec(),
        )
        .ok_or_else(|| "Failed to create image buffer".to_string())?
    };

    // Get original pixels
    let original_pixels = img.as_raw();

    // Windows: check that every image has a non-zero-ish Alpha channel
    let mut _transparency_bug_search = false;
    #[cfg(target_os = "windows")]
    {
        _transparency_bug_search = original_pixels.iter().skip(3).step_by(4).all(|&a| a <= 2);
    }

    // For non-transparent images: manually account for the zero'ing out of the Alpha channel
    let pixels = if !transparent || _transparency_bug_search {
        // Only clone if we need to modify
        let mut modified = original_pixels.to_vec();
        modified
            .iter_mut()
            .skip(3)
            .step_by(4)
            .for_each(|a| *a = 255);
        std::borrow::Cow::Owned(modified)
    } else {
        // No modification needed, use the original data
        std::borrow::Cow::Borrowed(original_pixels)
    };

    // Check if image has alpha transparency
    let has_alpha = crate::util::has_alpha_transparency(&pixels);

    let (encoded_bytes, extension) = if has_alpha {
        // Encode to PNG to preserve transparency with best compression
        let mut png_data = Vec::new();
        let encoder = ::image::codecs::png::PngEncoder::new_with_quality(
            &mut png_data,
            ::image::codecs::png::CompressionType::Best,
            ::image::codecs::png::FilterType::Adaptive,
        );
        encoder
            .write_image(
                &pixels,
                img.width(),
                img.height(),
                ::image::ExtendedColorType::Rgba8,
            )
            .map_err(|e| e.to_string())?;
        (png_data, String::from("png"))
    } else {
        // Convert to JPEG for better compression (no alpha needed)
        let rgb_img = ::image::DynamicImage::ImageRgba8(
            ::image::RgbaImage::from_raw(img.width(), img.height(), pixels.to_vec())
                .ok_or_else(|| "Failed to create RGBA image".to_string())?,
        )
        .to_rgb8();

        let mut jpeg_data = Vec::new();
        let mut cursor = std::io::Cursor::new(&mut jpeg_data);
        let encoder = ::image::codecs::jpeg::JpegEncoder::new_with_quality(&mut cursor, 85);
        encoder
            .write_image(
                rgb_img.as_raw(),
                img.width(),
                img.height(),
                ::image::ExtendedColorType::Rgb8,
            )
            .map_err(|e| e.to_string())?;
        (jpeg_data, String::from("jpg"))
    };

    // Generate image metadata with Blurhash and dimensions
    let img_meta: Option<ImageMetadata> =
        util::generate_blurhash_from_rgba(img.as_raw(), img.width(), img.height()).map(
            |blurhash| ImageMetadata {
                blurhash,
                width: img.width(),
                height: img.height(),
            },
        );

    // Generate an Attachment File
    let attachment_file = AttachmentFile {
        bytes: encoded_bytes,
        img_meta,
        extension,
        file_name: None,
    };

    // Message the file to the intended user
    message(
        receiver,
        String::new(),
        replied_to,
        Some(attachment_file),
        None,
    )
    .await
}

#[tauri::command]
pub async fn voice_message(
    receiver: String,
    replied_to: String,
    bytes: Vec<u8>,
) -> Result<bool, String> {
    crate::session::heartbeat();
    // Generate an Attachment File
    let attachment_file = AttachmentFile {
        bytes,
        img_meta: None,
        extension: String::from("wav"),
        file_name: None,
    };

    // Message the file to the intended user
    message(
        receiver,
        String::new(),
        replied_to,
        Some(attachment_file),
        None,
    )
    .await
}

/// Cache for bytes received from JavaScript (for Android file handling)
static JS_FILE_CACHE: Lazy<std::sync::Mutex<Option<(Vec<u8>, String, String)>>> =
    Lazy::new(|| std::sync::Mutex::new(None));

/// Cache for compressed bytes from JavaScript file
static JS_COMPRESSION_CACHE: Lazy<TokioMutex<Option<CachedCompressedImage>>> =
    Lazy::new(|| TokioMutex::new(None));

/// Response from caching file bytes, includes preview for images
#[derive(serde::Serialize)]
pub struct CacheFileBytesResult {
    pub size: u64,
    pub name: String,
    pub extension: String,
    /// Base64 data URL for image preview (only for supported image types)
    pub preview: Option<String>,
}

/// Cache file bytes received from JavaScript (for Android)
/// This is called immediately when a file is selected via the WebView file input
/// Returns file info and a thumbnail preview for images
#[tauri::command]
pub fn cache_file_bytes(
    bytes: Vec<u8>,
    file_name: String,
    extension: String,
) -> Result<CacheFileBytesResult, String> {
    let size = bytes.len() as u64;

    // Generate preview for supported image types
    let preview = if matches!(
        extension.as_str(),
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "tiff" | "tif" | "ico"
    ) {
        generate_image_preview_from_bytes(&bytes, 15).ok()
    } else {
        None
    };

    let mut cache = JS_FILE_CACHE.lock().unwrap();
    *cache = Some((bytes, file_name.clone(), extension.clone()));

    Ok(CacheFileBytesResult {
        size,
        name: file_name,
        extension,
        preview,
    })
}

/// Get cached file info (for preview display)
#[tauri::command]
pub fn get_cached_file_info() -> Result<Option<FileInfo>, String> {
    let cache = JS_FILE_CACHE.lock().unwrap();
    match &*cache {
        Some((bytes, name, ext)) => Ok(Some(FileInfo {
            size: bytes.len() as u64,
            name: name.clone(),
            extension: ext.clone(),
        })),
        None => Ok(None),
    }
}

/// Get base64 preview of cached image bytes
/// Uses ultra-fast nearest-neighbor downsampling for performance
#[tauri::command]
pub fn get_cached_image_preview(quality: u32) -> Result<String, String> {
    let quality = quality.clamp(1, 100);

    let cache = JS_FILE_CACHE.lock().unwrap();
    let (bytes, _, _) = cache.as_ref().ok_or("No cached file")?;
    let bytes = bytes.clone();
    drop(cache);

    let img =
        ::image::load_from_memory(&bytes).map_err(|e| format!("Failed to decode image: {}", e))?;

    let (width, height) = (img.width(), img.height());
    let new_width = ((width * quality) / 100).max(1);
    let new_height = ((height * quality) / 100).max(1);

    // Convert to RGBA8 for fast nearest-neighbor downsampling
    let rgba = img.to_rgba8();
    let pixels = rgba.as_raw();

    // Use ultra-fast nearest-neighbor downsampling
    let resized_pixels =
        crate::util::nearest_neighbor_downsample(pixels, width, height, new_width, new_height);

    // Check if image has alpha transparency
    let has_alpha = crate::util::has_alpha_transparency(&resized_pixels);

    use base64::Engine;

    if has_alpha {
        // Encode to PNG to preserve transparency with best compression
        let mut png_bytes = Vec::new();
        let encoder = ::image::codecs::png::PngEncoder::new_with_quality(
            &mut png_bytes,
            ::image::codecs::png::CompressionType::Best,
            ::image::codecs::png::FilterType::Adaptive,
        );
        encoder
            .write_image(
                &resized_pixels,
                new_width,
                new_height,
                ::image::ExtendedColorType::Rgba8,
            )
            .map_err(|e| format!("Failed to encode preview: {}", e))?;

        let base64_str = base64::engine::general_purpose::STANDARD.encode(&png_bytes);
        Ok(format!("data:image/png;base64,{}", base64_str))
    } else {
        // Convert RGBA to RGB for JPEG encoding (no alpha needed)
        let rgb_pixels: Vec<u8> = resized_pixels
            .chunks_exact(4)
            .flat_map(|rgba| [rgba[0], rgba[1], rgba[2]])
            .collect();

        // Encode to JPEG
        let mut jpeg_bytes = Vec::new();
        let mut cursor = std::io::Cursor::new(&mut jpeg_bytes);
        let encoder = ::image::codecs::jpeg::JpegEncoder::new_with_quality(&mut cursor, 70);
        encoder
            .write_image(
                &rgb_pixels,
                new_width,
                new_height,
                ::image::ExtendedColorType::Rgb8,
            )
            .map_err(|e| format!("Failed to encode preview: {}", e))?;

        let base64_str = base64::engine::general_purpose::STANDARD.encode(&jpeg_bytes);
        Ok(format!("data:image/jpeg;base64,{}", base64_str))
    }
}

/// Start compression of cached bytes
#[tauri::command]
pub async fn start_cached_bytes_compression() -> Result<(), String> {
    // Get bytes from cache
    let (bytes, _, extension) = {
        let cache = JS_FILE_CACHE.lock().unwrap();
        cache.clone().ok_or("No cached file")?
    };

    // Clear any previous compression result
    {
        let mut comp_cache = JS_COMPRESSION_CACHE.lock().await;
        *comp_cache = None;
    }

    // Spawn compression task
    tokio::spawn(async move {
        let result = compress_bytes_internal(&bytes, &extension);
        let mut comp_cache = JS_COMPRESSION_CACHE.lock().await;
        *comp_cache = result.ok();
    });

    Ok(())
}

/// Get compression status for cached bytes
#[tauri::command]
pub async fn get_cached_bytes_compression_status() -> Result<Option<CompressionEstimate>, String> {
    let comp_cache = JS_COMPRESSION_CACHE.lock().await;

    match &*comp_cache {
        Some(cached) => {
            let savings_percent =
                if cached.original_size > 0 && cached.compressed_size < cached.original_size {
                    ((cached.original_size - cached.compressed_size) * 100 / cached.original_size)
                        as u32
                } else {
                    0
                };

            Ok(Some(CompressionEstimate {
                original_size: cached.original_size,
                estimated_size: cached.compressed_size,
                savings_percent,
            }))
        }
        None => Ok(None),
    }
}

/// Send cached file (with optional compression)
#[tauri::command]
pub async fn send_cached_file(
    receiver: String,
    replied_to: String,
    use_compression: bool,
) -> Result<bool, String> {
    crate::session::heartbeat();
    const MIN_SAVINGS_PERCENT: u64 = 10;

    if use_compression {
        // Check if compression is complete
        let comp_cache = JS_COMPRESSION_CACHE.lock().await;
        if let Some(compressed) = &*comp_cache {
            // Check if compression provides significant savings
            let savings_percent = if compressed.original_size > 0
                && compressed.compressed_size < compressed.original_size
            {
                ((compressed.original_size - compressed.compressed_size) * 100)
                    / compressed.original_size
            } else {
                0
            };

            if savings_percent >= MIN_SAVINGS_PERCENT {
                // Use compressed version
                let attachment_file = AttachmentFile {
                    bytes: compressed.bytes.clone(),
                    extension: compressed.extension.clone(),
                    img_meta: compressed.img_meta.clone(),
                    file_name: None,
                };
                drop(comp_cache);

                // Clear caches
                *JS_FILE_CACHE.lock().unwrap() = None;
                *JS_COMPRESSION_CACHE.lock().await = None;

                return message(
                    receiver,
                    String::new(),
                    replied_to,
                    Some(attachment_file),
                    None,
                )
                .await;
            }
        }
        drop(comp_cache);
    }

    // Use original bytes - compress on-the-fly if use_compression is true
    let (original_bytes, _, original_extension) = {
        let mut cache = JS_FILE_CACHE.lock().unwrap();
        cache.take().ok_or("No cached file")?
    };

    // Clear compression cache
    *JS_COMPRESSION_CACHE.lock().await = None;

    // Process images: compress if use_compression is true, otherwise just generate metadata
    let (bytes, extension, img_meta) = if matches!(
        original_extension.as_str(),
        "png" | "jpg" | "jpeg" | "webp" | "tiff" | "tif" | "ico"
    ) {
        if let Ok(img) = ::image::load_from_memory(&original_bytes) {
            let rgba_img = img.to_rgba8();
            let blurhash_meta = crate::util::generate_blurhash_from_rgba(
                rgba_img.as_raw(),
                img.width(),
                img.height(),
            )
            .map(|blurhash| ImageMetadata {
                blurhash,
                width: img.width(),
                height: img.height(),
            });

            if use_compression {
                // Compress on-the-fly since pre-compression wasn't ready
                let has_alpha = crate::util::has_alpha_transparency(rgba_img.as_raw());

                if has_alpha {
                    // Keep as PNG with best compression
                    let mut png_bytes = Vec::new();
                    let encoder = ::image::codecs::png::PngEncoder::new_with_quality(
                        &mut png_bytes,
                        ::image::codecs::png::CompressionType::Best,
                        ::image::codecs::png::FilterType::Adaptive,
                    );
                    if encoder
                        .write_image(
                            rgba_img.as_raw(),
                            img.width(),
                            img.height(),
                            ::image::ExtendedColorType::Rgba8,
                        )
                        .is_ok()
                    {
                        (png_bytes, "png".to_string(), blurhash_meta)
                    } else {
                        (original_bytes, original_extension, blurhash_meta)
                    }
                } else {
                    // Convert to JPEG for better compression
                    let rgb_img = img.to_rgb8();
                    let mut jpeg_bytes = Vec::new();
                    let mut cursor = std::io::Cursor::new(&mut jpeg_bytes);
                    let encoder =
                        ::image::codecs::jpeg::JpegEncoder::new_with_quality(&mut cursor, 85);
                    if encoder
                        .write_image(
                            rgb_img.as_raw(),
                            img.width(),
                            img.height(),
                            ::image::ExtendedColorType::Rgb8,
                        )
                        .is_ok()
                    {
                        (jpeg_bytes, "jpg".to_string(), blurhash_meta)
                    } else {
                        (original_bytes, original_extension, blurhash_meta)
                    }
                }
            } else {
                // No compression - just use original bytes with metadata
                (original_bytes, original_extension, blurhash_meta)
            }
        } else {
            (original_bytes, original_extension, None)
        }
    } else if original_extension == "gif" {
        // For GIFs, just generate metadata but keep original bytes
        let img_meta = if let Ok(img) = ::image::load_from_memory(&original_bytes) {
            let rgba_img = img.to_rgba8();
            crate::util::generate_blurhash_from_rgba(rgba_img.as_raw(), img.width(), img.height())
                .map(|blurhash| ImageMetadata {
                    blurhash,
                    width: img.width(),
                    height: img.height(),
                })
        } else {
            None
        };
        (original_bytes, original_extension, img_meta)
    } else {
        (original_bytes, original_extension, None)
    };

    let attachment_file = AttachmentFile {
        bytes,
        extension,
        img_meta,
        file_name: None,
    };

    message(
        receiver,
        String::new(),
        replied_to,
        Some(attachment_file),
        None,
    )
    .await
}

/// Clear cached file bytes
#[tauri::command]
pub async fn clear_cached_file() -> Result<(), String> {
    *JS_FILE_CACHE.lock().unwrap() = None;
    *JS_COMPRESSION_CACHE.lock().await = None;
    Ok(())
}

/// Clear Android file cache for a specific file path
/// This should be called when the user cancels file selection or after sending
#[tauri::command]
pub fn clear_android_file_cache(file_path: String) -> Result<(), String> {
    let mut cache = ANDROID_FILE_CACHE.lock().unwrap();
    cache.remove(&file_path);
    Ok(())
}

/// Clear all Android file cache entries
/// This is a cleanup function to ensure no stale data remains
#[tauri::command]
pub fn clear_all_android_file_cache() -> Result<(), String> {
    let mut cache = ANDROID_FILE_CACHE.lock().unwrap();
    cache.clear();
    Ok(())
}

/// Send file bytes directly from the frontend (used for Android optimized flow)
/// This receives the file bytes from JavaScript and sends them as an attachment
#[tauri::command]
pub async fn send_file_bytes(
    receiver: String,
    replied_to: String,
    file_bytes: Vec<u8>,
    file_name: String,
    use_compression: bool,
    content: String,
    virtual_bucket: Option<String>,
) -> Result<bool, String> {
    crate::session::heartbeat();
    let caption = content.trim().to_string();
    const MIN_SAVINGS_PERCENT: u64 = 10;
    // Empty/whitespace names are treated as "no name supplied".
    let file_name_opt = if file_name.trim().is_empty() {
        None
    } else {
        Some(file_name.clone())
    };

    // Extract extension from filename and fall back to sniffing bytes when
    // the extension is missing or unrecognized (e.g. AVIF/HEIC with no suffix).
    let declared_extension = file_name.rsplit('.').next().unwrap_or("").to_lowercase();
    let (extension, mime_type) = util::sniff_extension_and_mime(&file_bytes, &declared_extension);

    eprintln!(
        "[send_file_bytes] file_name={} declared_ext={} sniffed_ext={} mime={} len={}",
        file_name,
        declared_extension,
        extension,
        mime_type,
        file_bytes.len()
    );

    let is_image = matches!(
        extension.as_str(),
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "tiff" | "tif" | "ico"
    );

    // Try compression if requested and it's an image (not GIF)
    if use_compression && is_image && extension != "gif" {
        match compress_bytes_internal(&file_bytes, &extension) {
            Ok(compressed) => {
                // Check if compression provides significant savings
                let savings_percent = if compressed.original_size > 0
                    && compressed.compressed_size < compressed.original_size
                {
                    ((compressed.original_size - compressed.compressed_size) * 100)
                        / compressed.original_size
                } else {
                    0
                };

                if savings_percent >= MIN_SAVINGS_PERCENT {
                    // Use compressed version
                    let attachment_file = AttachmentFile {
                        bytes: compressed.bytes,
                        extension: compressed.extension,
                        img_meta: compressed.img_meta,
                        file_name: file_name_opt.clone(),
                    };

                    return message(
                        receiver,
                        caption,
                        replied_to,
                        Some(attachment_file),
                        virtual_bucket,
                    )
                    .await;
                }
            }
            Err(e) => {
                // Log compression error but continue with original
                eprintln!("Compression failed, using original: {}", e);
            }
        }
    }

    // Use original bytes
    // Generate image metadata if applicable
    let img_meta = if is_image {
        if let Ok(img) = ::image::load_from_memory(&file_bytes) {
            let rgba_img = img.to_rgba8();
            crate::util::generate_blurhash_from_rgba(rgba_img.as_raw(), img.width(), img.height())
                .map(|blurhash| ImageMetadata {
                    blurhash,
                    width: img.width(),
                    height: img.height(),
                })
        } else {
            None
        }
    } else {
        None
    };

    let attachment_file = AttachmentFile {
        bytes: file_bytes,
        extension,
        img_meta,
        file_name: file_name_opt,
    };

    message(
        receiver,
        caption,
        replied_to,
        Some(attachment_file),
        virtual_bucket,
    )
    .await
}

/// Internal function to compress bytes
fn compress_bytes_internal(bytes: &[u8], extension: &str) -> Result<CachedCompressedImage, String> {
    let original_size = bytes.len() as u64;

    // For GIFs, skip compression to preserve animation
    if extension == "gif" {
        let img =
            ::image::load_from_memory(bytes).map_err(|e| format!("Failed to decode GIF: {}", e))?;

        let (width, height) = (img.width(), img.height());
        let rgba_img = img.to_rgba8();

        let img_meta = crate::util::generate_blurhash_from_rgba(rgba_img.as_raw(), width, height)
            .map(|blurhash| ImageMetadata {
                blurhash,
                width,
                height,
            });

        return Ok(CachedCompressedImage {
            bytes: bytes.to_vec(),
            extension: "gif".to_string(),
            img_meta,
            original_size,
            compressed_size: original_size,
        });
    }

    // Load and decode the image
    let img =
        ::image::load_from_memory(bytes).map_err(|e| format!("Failed to decode image: {}", e))?;

    // Determine target dimensions (max 1920px on longest side)
    let (width, height) = (img.width(), img.height());
    let max_dimension = 1920u32;

    let (new_width, new_height) = if width > max_dimension || height > max_dimension {
        if width > height {
            let ratio = max_dimension as f32 / width as f32;
            (max_dimension, (height as f32 * ratio) as u32)
        } else {
            let ratio = max_dimension as f32 / height as f32;
            ((width as f32 * ratio) as u32, max_dimension)
        }
    } else {
        (width, height)
    };

    // Resize if needed
    let resized_img = if new_width != width || new_height != height {
        img.resize(
            new_width,
            new_height,
            ::image::imageops::FilterType::Lanczos3,
        )
    } else {
        img
    };

    let rgba_img = resized_img.to_rgba8();
    let actual_width = rgba_img.width();
    let actual_height = rgba_img.height();

    // Check if image has alpha transparency
    let has_alpha = crate::util::has_alpha_transparency(rgba_img.as_raw());

    let mut compressed_bytes = Vec::new();
    let extension: String;

    if has_alpha {
        // Encode to PNG to preserve transparency with best compression
        let encoder = ::image::codecs::png::PngEncoder::new_with_quality(
            &mut compressed_bytes,
            ::image::codecs::png::CompressionType::Best,
            ::image::codecs::png::FilterType::Adaptive,
        );
        encoder
            .write_image(
                rgba_img.as_raw(),
                actual_width,
                actual_height,
                ::image::ExtendedColorType::Rgba8,
            )
            .map_err(|e| format!("Failed to encode PNG: {}", e))?;
        extension = "png".to_string();
    } else {
        // Convert to RGB for JPEG (no alpha needed)
        let mut cursor = std::io::Cursor::new(&mut compressed_bytes);
        let rgb_img = resized_img.to_rgb8();
        let mut encoder = ::image::codecs::jpeg::JpegEncoder::new_with_quality(&mut cursor, 85);
        encoder
            .encode(
                rgb_img.as_raw(),
                actual_width,
                actual_height,
                ::image::ExtendedColorType::Rgb8.into(),
            )
            .map_err(|e| format!("Failed to encode JPEG: {}", e))?;
        extension = "jpg".to_string();
    }

    let img_meta =
        crate::util::generate_blurhash_from_rgba(rgba_img.as_raw(), actual_width, actual_height)
            .map(|blurhash| ImageMetadata {
                blurhash,
                width: actual_width,
                height: actual_height,
            });

    let compressed_size = compressed_bytes.len() as u64;

    Ok(CachedCompressedImage {
        bytes: compressed_bytes,
        extension,
        img_meta,
        original_size,
        compressed_size,
    })
}

#[tauri::command]
pub async fn file_message(
    receiver: String,
    replied_to: String,
    file_path: String,
) -> Result<bool, String> {
    crate::session::heartbeat();
    // Load the file as AttachmentFile
    let mut attachment_file = {
        #[cfg(not(target_os = "android"))]
        {
            let path = std::path::Path::new(&file_path);

            // Check if file exists first
            if !path.exists() {
                return Err(format!("File does not exist: {}", file_path));
            }

            // Read file bytes
            let bytes =
                std::fs::read(&file_path).map_err(|e| format!("Failed to read file: {}", e))?;

            // Check if file is empty
            if bytes.is_empty() {
                return Err(format!("File is empty (0 bytes): {}", file_path));
            }

            // Extract extension from filepath
            let extension = file_path.rsplit('.').next().unwrap_or("bin").to_lowercase();

            AttachmentFile {
                bytes,
                img_meta: None,
                extension,
                file_name: None,
            }
        }
        #[cfg(target_os = "android")]
        {
            // First check if we have cached bytes for this URI
            let cache = ANDROID_FILE_CACHE.lock().unwrap();
            if let Some((cached_bytes, ext, _, _)) = cache.get(&file_path) {
                let bytes = cached_bytes.clone();
                let extension = ext.clone();
                drop(cache);

                // Clear the cache after use
                ANDROID_FILE_CACHE.lock().unwrap().remove(&file_path);

                AttachmentFile {
                    bytes,
                    img_meta: None,
                    extension,
                    file_name: None,
                }
            } else {
                drop(cache);
                // Fall back to reading directly (may fail if permission expired)
                filesystem::read_android_uri(file_path)?
            }
        }
    };

    // Generate image metadata if the file is an image
    if matches!(
        attachment_file.extension.as_str(),
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "tiff" | "tif" | "ico"
    ) {
        // Try to load and decode the image
        if let Ok(img) = ::image::load_from_memory(&attachment_file.bytes) {
            let rgba_img = img.to_rgba8();
            attachment_file.img_meta =
                util::generate_blurhash_from_rgba(rgba_img.as_raw(), img.width(), img.height())
                    .map(|blurhash| ImageMetadata {
                        blurhash,
                        width: img.width(),
                        height: img.height(),
                    });
        }
    }

    // Message the file to the intended user
    message(
        receiver,
        String::new(),
        replied_to,
        Some(attachment_file),
        None,
    )
    .await
}

/// File info structure for the frontend
#[derive(serde::Serialize)]
pub struct FileInfo {
    pub size: u64,
    pub name: String,
    pub extension: String,
}

/// Response from caching an Android file, includes preview for images
#[derive(serde::Serialize)]
pub struct AndroidFileCacheResult {
    pub size: u64,
    pub name: String,
    pub extension: String,
    /// Base64 data URL for image preview (only for supported image types)
    pub preview: Option<String>,
}

/// Cache an Android content URI's bytes immediately after file selection.
/// This must be called immediately after the file picker returns, before the permission expires.
/// On non-Android platforms, this just returns file info without caching.
/// For Android, also generates a compressed base64 preview for images.
#[tauri::command]
pub fn cache_android_file(file_path: String) -> Result<AndroidFileCacheResult, String> {
    #[cfg(not(target_os = "android"))]
    {
        // On non-Android platforms, just return file info without caching
        let path = std::path::Path::new(&file_path);

        if !path.exists() {
            return Err(format!("File does not exist: {}", file_path));
        }

        let metadata = std::fs::metadata(&file_path)
            .map_err(|e| format!("Failed to get file metadata: {}", e))?;

        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("unknown")
            .to_string();

        let extension = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_lowercase();

        Ok(AndroidFileCacheResult {
            size: metadata.len(),
            name,
            extension,
            preview: None, // Desktop doesn't need preview from this function
        })
    }
    #[cfg(target_os = "android")]
    {
        // Read the file using the same method as avatar upload (read_android_uri)
        // This uses getType() instead of query() which may have different permission behavior
        let attachment = filesystem::read_android_uri(file_path.clone())?;
        let bytes = attachment.bytes;
        let extension = attachment.extension.clone();
        let size = bytes.len() as u64;

        // For Android content URIs, we can't easily get the display name without query()
        // which may fail due to permissions. Use a generic name with the extension.
        let name = format!("file.{}", extension);

        // Generate preview for supported image types
        let preview = if matches!(
            extension.as_str(),
            "png" | "jpg" | "jpeg" | "gif" | "webp" | "tiff" | "tif" | "ico"
        ) {
            generate_image_preview_from_bytes(&bytes, 15).ok()
        } else {
            None
        };

        // Cache the bytes
        let mut cache = ANDROID_FILE_CACHE.lock().unwrap();
        cache.insert(file_path, (bytes, extension.clone(), name.clone(), size));

        Ok(AndroidFileCacheResult {
            size,
            name,
            extension,
            preview,
        })
    }
}

/// Generate a compressed base64 preview from image bytes
/// Quality is a percentage (1-100) that determines the preview size
/// Uses ultra-fast nearest-neighbor downsampling for performance
/// For files smaller than 5MB or GIFs, returns the original image as base64 (no resizing)
fn generate_image_preview_from_bytes(bytes: &[u8], quality: u32) -> Result<String, String> {
    use base64::Engine;

    const SKIP_RESIZE_THRESHOLD: usize = 5 * 1024 * 1024; // 5MB

    // Detect if this is a GIF (we never resize GIFs to preserve animation)
    let is_gif = bytes.starts_with(b"GIF");

    // For small files or GIFs, just return the original as base64 (skip resizing)
    if bytes.len() < SKIP_RESIZE_THRESHOLD || is_gif {
        let base64_str = base64::engine::general_purpose::STANDARD.encode(bytes);

        // Detect image type from magic bytes for correct MIME type
        let mime_type = if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
            "image/jpeg"
        } else if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47]) {
            "image/png"
        } else if is_gif {
            "image/gif"
        } else if bytes.starts_with(b"RIFF") && bytes.len() > 12 && &bytes[8..12] == b"WEBP" {
            "image/webp"
        } else if bytes.len() >= 4
            && ((bytes[0..2] == [0x49, 0x49] && bytes[2..4] == [0x2A, 0x00])
                || (bytes[0..2] == [0x4D, 0x4D] && bytes[2..4] == [0x00, 0x2A]))
        {
            // TIFF: II (little-endian) or MM (big-endian) followed by 42
            "image/tiff"
        } else if bytes.starts_with(&[0x00, 0x00, 0x01, 0x00]) {
            // ICO format
            "image/x-icon"
        } else {
            "image/jpeg" // Default fallback
        };

        return Ok(format!("data:{};base64,{}", mime_type, base64_str));
    }

    let quality = quality.clamp(1, 100);

    let img =
        ::image::load_from_memory(bytes).map_err(|e| format!("Failed to decode image: {}", e))?;

    let (width, height) = (img.width(), img.height());
    let new_width = ((width * quality) / 100).max(1);
    let new_height = ((height * quality) / 100).max(1);

    // Convert to RGBA8 for fast nearest-neighbor downsampling
    let rgba = img.to_rgba8();
    let pixels = rgba.as_raw();

    // Use ultra-fast nearest-neighbor downsampling
    let resized_pixels =
        crate::util::nearest_neighbor_downsample(pixels, width, height, new_width, new_height);

    // Check if image has alpha transparency
    let has_alpha = crate::util::has_alpha_transparency(&resized_pixels);

    if has_alpha {
        // Encode to PNG to preserve transparency with best compression
        let mut png_bytes = Vec::new();
        let encoder = ::image::codecs::png::PngEncoder::new_with_quality(
            &mut png_bytes,
            ::image::codecs::png::CompressionType::Best,
            ::image::codecs::png::FilterType::Adaptive,
        );
        encoder
            .write_image(
                &resized_pixels,
                new_width,
                new_height,
                ::image::ExtendedColorType::Rgba8,
            )
            .map_err(|e| format!("Failed to encode preview: {}", e))?;

        let base64_str = base64::engine::general_purpose::STANDARD.encode(&png_bytes);
        Ok(format!("data:image/png;base64,{}", base64_str))
    } else {
        // Convert RGBA to RGB for JPEG encoding (no alpha needed)
        let rgb_pixels: Vec<u8> = resized_pixels
            .chunks_exact(4)
            .flat_map(|rgba| [rgba[0], rgba[1], rgba[2]])
            .collect();

        // Encode to JPEG
        let mut jpeg_bytes = Vec::new();
        let mut cursor = std::io::Cursor::new(&mut jpeg_bytes);
        let encoder = ::image::codecs::jpeg::JpegEncoder::new_with_quality(&mut cursor, 70);
        encoder
            .write_image(
                &rgb_pixels,
                new_width,
                new_height,
                ::image::ExtendedColorType::Rgb8,
            )
            .map_err(|e| format!("Failed to encode preview: {}", e))?;

        let base64_str = base64::engine::general_purpose::STANDARD.encode(&jpeg_bytes);
        Ok(format!("data:image/jpeg;base64,{}", base64_str))
    }
}

/// Get file information (size, name, extension)
#[tauri::command]
pub fn get_file_info(file_path: String) -> Result<FileInfo, String> {
    #[cfg(not(target_os = "android"))]
    {
        let path = std::path::Path::new(&file_path);

        if !path.exists() {
            return Err(format!("File does not exist: {}", file_path));
        }

        let metadata = std::fs::metadata(&file_path)
            .map_err(|e| format!("Failed to get file metadata: {}", e))?;

        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("unknown")
            .to_string();

        let extension = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_lowercase();

        Ok(FileInfo {
            size: metadata.len(),
            name,
            extension,
        })
    }
    #[cfg(target_os = "android")]
    {
        // First check if we have cached bytes for this URI
        let cache = ANDROID_FILE_CACHE.lock().unwrap();
        if let Some((bytes, extension, name, _)) = cache.get(&file_path) {
            return Ok(FileInfo {
                size: bytes.len() as u64,
                name: name.clone(),
                extension: extension.clone(),
            });
        }
        drop(cache);

        // Fall back to querying the URI directly (may fail if permission expired)
        filesystem::get_android_uri_info(file_path)
    }
}

/// Get a base64 preview of an image (for Android where convertFileSrc doesn't work)
/// The quality parameter (1-100) determines the resize percentage
/// Uses ultra-fast nearest-neighbor downsampling for performance
#[tauri::command]
pub fn get_image_preview_base64(file_path: String, quality: u32) -> Result<String, String> {
    let quality = quality.clamp(1, 100);

    #[cfg(not(target_os = "android"))]
    {
        let bytes = std::fs::read(&file_path).map_err(|e| format!("Failed to read file: {}", e))?;

        // image::load_from_memory / ImageReader::decode() never apply EXIF orientation on their
        // own (the crate only exposes it via ImageDecoder::orientation()), so a sideways phone
        // photo would otherwise preview/crop rotated. Read the orientation off the decoder before
        // consuming it, then apply it to the decoded pixels.
        let reader = ::image::ImageReader::new(std::io::Cursor::new(bytes.as_slice()))
            .with_guessed_format()
            .map_err(|e| format!("Failed to read image data: {}", e))?;
        let mut decoder = reader
            .into_decoder()
            .map_err(|e| format!("Failed to decode image: {}", e))?;
        let orientation = ::image::ImageDecoder::orientation(&mut decoder)
            .unwrap_or(::image::metadata::Orientation::NoTransforms);
        let mut img = ::image::DynamicImage::from_decoder(decoder)
            .map_err(|e| format!("Failed to decode image: {}", e))?;
        img.apply_orientation(orientation);

        let (width, height) = (img.width(), img.height());
        let new_width = ((width * quality) / 100).max(1);
        let new_height = ((height * quality) / 100).max(1);

        // Convert to RGBA8 for fast nearest-neighbor downsampling
        let rgba = img.to_rgba8();
        let pixels = rgba.as_raw();

        // Use ultra-fast nearest-neighbor downsampling
        let resized_pixels =
            crate::util::nearest_neighbor_downsample(pixels, width, height, new_width, new_height);

        // Check if image has alpha transparency
        let has_alpha = crate::util::has_alpha_transparency(&resized_pixels);

        use base64::Engine;

        if has_alpha {
            // Encode to PNG to preserve transparency with best compression
            let mut png_bytes = Vec::new();
            let encoder = ::image::codecs::png::PngEncoder::new_with_quality(
                &mut png_bytes,
                ::image::codecs::png::CompressionType::Best,
                ::image::codecs::png::FilterType::Adaptive,
            );
            encoder
                .write_image(
                    &resized_pixels,
                    new_width,
                    new_height,
                    ::image::ExtendedColorType::Rgba8,
                )
                .map_err(|e| format!("Failed to encode preview: {}", e))?;

            let base64_str = base64::engine::general_purpose::STANDARD.encode(&png_bytes);
            Ok(format!("data:image/png;base64,{}", base64_str))
        } else {
            // Convert RGBA to RGB for JPEG encoding (no alpha needed)
            let rgb_pixels: Vec<u8> = resized_pixels
                .chunks_exact(4)
                .flat_map(|rgba| [rgba[0], rgba[1], rgba[2]])
                .collect();

            // Encode to JPEG
            let mut jpeg_bytes = Vec::new();
            let mut cursor = std::io::Cursor::new(&mut jpeg_bytes);
            let encoder = ::image::codecs::jpeg::JpegEncoder::new_with_quality(&mut cursor, 70);
            encoder
                .write_image(
                    &rgb_pixels,
                    new_width,
                    new_height,
                    ::image::ExtendedColorType::Rgb8,
                )
                .map_err(|e| format!("Failed to encode preview: {}", e))?;

            let base64_str = base64::engine::general_purpose::STANDARD.encode(&jpeg_bytes);
            Ok(format!("data:image/jpeg;base64,{}", base64_str))
        }
    }

    #[cfg(target_os = "android")]
    {
        // First check if we have cached bytes for this URI
        let bytes = {
            let cache = ANDROID_FILE_CACHE.lock().unwrap();
            if let Some((cached_bytes, _, _, _)) = cache.get(&file_path) {
                cached_bytes.clone()
            } else {
                drop(cache);
                // Fall back to reading directly (may fail if permission expired)
                filesystem::read_android_uri_bytes(file_path)?.0
            }
        };

        let img = ::image::load_from_memory(&bytes)
            .map_err(|e| format!("Failed to decode image: {}", e))?;

        let (width, height) = (img.width(), img.height());
        let new_width = ((width * quality) / 100).max(1);
        let new_height = ((height * quality) / 100).max(1);

        // Convert to RGBA8 for fast nearest-neighbor downsampling
        let rgba = img.to_rgba8();
        let pixels = rgba.as_raw();

        // Use ultra-fast nearest-neighbor downsampling
        let resized_pixels =
            crate::util::nearest_neighbor_downsample(pixels, width, height, new_width, new_height);

        // Check if image has alpha transparency
        let has_alpha = crate::util::has_alpha_transparency(&resized_pixels);

        use base64::Engine;

        if has_alpha {
            // Encode to PNG to preserve transparency with best compression
            let mut png_bytes = Vec::new();
            let encoder = ::image::codecs::png::PngEncoder::new_with_quality(
                &mut png_bytes,
                ::image::codecs::png::CompressionType::Best,
                ::image::codecs::png::FilterType::Adaptive,
            );
            encoder
                .write_image(
                    &resized_pixels,
                    new_width,
                    new_height,
                    ::image::ExtendedColorType::Rgba8,
                )
                .map_err(|e| format!("Failed to encode preview: {}", e))?;

            let base64_str = base64::engine::general_purpose::STANDARD.encode(&png_bytes);
            Ok(format!("data:image/png;base64,{}", base64_str))
        } else {
            // Convert RGBA to RGB for JPEG encoding (no alpha needed)
            let rgb_pixels: Vec<u8> = resized_pixels
                .chunks_exact(4)
                .flat_map(|rgba| [rgba[0], rgba[1], rgba[2]])
                .collect();

            // Encode to JPEG
            let mut jpeg_bytes = Vec::new();
            let mut cursor = std::io::Cursor::new(&mut jpeg_bytes);
            let encoder = ::image::codecs::jpeg::JpegEncoder::new_with_quality(&mut cursor, 70);
            encoder
                .write_image(
                    &rgb_pixels,
                    new_width,
                    new_height,
                    ::image::ExtendedColorType::Rgb8,
                )
                .map_err(|e| format!("Failed to encode preview: {}", e))?;

            let base64_str = base64::engine::general_purpose::STANDARD.encode(&jpeg_bytes);
            Ok(format!("data:image/jpeg;base64,{}", base64_str))
        }
    }
}

/// Send a file with compression (for images)
#[tauri::command]
pub async fn file_message_compressed(
    receiver: String,
    replied_to: String,
    file_path: String,
) -> Result<bool, String> {
    crate::session::heartbeat();
    // Load the file as AttachmentFile
    let mut attachment_file = {
        #[cfg(not(target_os = "android"))]
        {
            let path = std::path::Path::new(&file_path);

            // Check if file exists first
            if !path.exists() {
                return Err(format!("File does not exist: {}", file_path));
            }

            // Read file bytes
            let bytes =
                std::fs::read(&file_path).map_err(|e| format!("Failed to read file: {}", e))?;

            // Check if file is empty
            if bytes.is_empty() {
                return Err(format!("File is empty (0 bytes): {}", file_path));
            }

            // Extract extension from filepath
            let extension = file_path.rsplit('.').next().unwrap_or("bin").to_lowercase();

            AttachmentFile {
                bytes,
                img_meta: None,
                extension,
                file_name: None,
            }
        }
        #[cfg(target_os = "android")]
        {
            // First check if we have cached bytes for this URI
            let cache = ANDROID_FILE_CACHE.lock().unwrap();
            if let Some((cached_bytes, ext, _, _)) = cache.get(&file_path) {
                let bytes = cached_bytes.clone();
                let extension = ext.clone();
                drop(cache);

                // Clear the cache after use
                ANDROID_FILE_CACHE.lock().unwrap().remove(&file_path);

                AttachmentFile {
                    bytes,
                    img_meta: None,
                    extension,
                    file_name: None,
                }
            } else {
                drop(cache);
                // Fall back to reading directly (may fail if permission expired)
                filesystem::read_android_uri(file_path)?
            }
        }
    };

    // Compress the image if it's a supported format
    if matches!(
        attachment_file.extension.as_str(),
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "tiff" | "tif" | "ico"
    ) {
        if let Ok(img) = ::image::load_from_memory(&attachment_file.bytes) {
            // Determine target dimensions (max 1920px on longest side)
            let (width, height) = (img.width(), img.height());
            let max_dimension = 1920u32;

            let (new_width, new_height) = if width > max_dimension || height > max_dimension {
                if width > height {
                    let ratio = max_dimension as f32 / width as f32;
                    (max_dimension, (height as f32 * ratio) as u32)
                } else {
                    let ratio = max_dimension as f32 / height as f32;
                    ((width as f32 * ratio) as u32, max_dimension)
                }
            } else {
                (width, height)
            };

            // Resize if needed
            let resized_img = if new_width != width || new_height != height {
                img.resize(
                    new_width,
                    new_height,
                    ::image::imageops::FilterType::Lanczos3,
                )
            } else {
                img
            };

            // Get RGBA image for alpha check and blurhash
            let rgba_img = resized_img.to_rgba8();
            let actual_width = rgba_img.width();
            let actual_height = rgba_img.height();

            // Check if image has alpha transparency
            let has_alpha = crate::util::has_alpha_transparency(rgba_img.as_raw());

            let mut compressed_bytes = Vec::new();

            // Use JPEG for lossy compression (except for GIFs which should stay as GIF, and images with alpha)
            if attachment_file.extension == "gif" {
                // For GIFs, just resize but keep format
                let mut cursor = std::io::Cursor::new(&mut compressed_bytes);
                let mut encoder = ::image::codecs::gif::GifEncoder::new(&mut cursor);
                encoder
                    .encode(
                        rgba_img.as_raw(),
                        actual_width,
                        actual_height,
                        ::image::ExtendedColorType::Rgba8.into(),
                    )
                    .map_err(|e| format!("Failed to encode GIF: {}", e))?;
            } else if has_alpha {
                // Encode to PNG to preserve transparency with best compression
                let encoder = ::image::codecs::png::PngEncoder::new_with_quality(
                    &mut compressed_bytes,
                    ::image::codecs::png::CompressionType::Best,
                    ::image::codecs::png::FilterType::Adaptive,
                );
                encoder
                    .write_image(
                        rgba_img.as_raw(),
                        actual_width,
                        actual_height,
                        ::image::ExtendedColorType::Rgba8,
                    )
                    .map_err(|e| format!("Failed to encode PNG: {}", e))?;

                // Update extension to png since we're preserving alpha
                attachment_file.extension = "png".to_string();
            } else {
                // Convert to RGB for JPEG (no alpha needed)
                let mut cursor = std::io::Cursor::new(&mut compressed_bytes);
                let rgb_img = resized_img.to_rgb8();
                let mut encoder =
                    ::image::codecs::jpeg::JpegEncoder::new_with_quality(&mut cursor, 85);
                encoder
                    .encode(
                        rgb_img.as_raw(),
                        actual_width,
                        actual_height,
                        ::image::ExtendedColorType::Rgb8.into(),
                    )
                    .map_err(|e| format!("Failed to encode JPEG: {}", e))?;

                // Update extension to jpg since we converted
                attachment_file.extension = "jpg".to_string();
            }

            attachment_file.bytes = compressed_bytes;

            // Generate blurhash from the resized image
            attachment_file.img_meta = crate::util::generate_blurhash_from_rgba(
                rgba_img.as_raw(),
                actual_width,
                actual_height,
            )
            .map(|blurhash| ImageMetadata {
                blurhash,
                width: actual_width,
                height: actual_height,
            });
        }
    }

    // Message the file to the intended user
    message(
        receiver,
        String::new(),
        replied_to,
        Some(attachment_file),
        None,
    )
    .await
}

/// Compression estimate result
#[derive(serde::Serialize, Clone)]
pub struct CompressionEstimate {
    pub original_size: u64,
    pub estimated_size: u64,
    pub savings_percent: u32,
}

/// Start pre-compressing an image and cache the result
/// This is called when the file preview opens
#[tauri::command]
pub async fn start_image_precompression(file_path: String) -> Result<(), String> {
    // Mark as "in progress" by inserting None
    {
        let mut cache = COMPRESSION_CACHE.lock().await;
        cache.insert(file_path.clone(), None);
    }

    // Spawn the compression task
    let path_clone = file_path.clone();
    tokio::spawn(async move {
        let result = compress_image_internal(&path_clone);
        let mut cache = COMPRESSION_CACHE.lock().await;

        // Only store if still in cache (not cancelled)
        if cache.contains_key(&path_clone) {
            cache.insert(path_clone, result.ok());
        }
    });

    Ok(())
}

/// Get the compression status/result for a file
#[tauri::command]
pub async fn get_compression_status(
    file_path: String,
) -> Result<Option<CompressionEstimate>, String> {
    let cache = COMPRESSION_CACHE.lock().await;

    match cache.get(&file_path) {
        Some(Some(cached)) => {
            // Compression complete
            let savings_percent =
                if cached.original_size > 0 && cached.compressed_size < cached.original_size {
                    ((cached.original_size - cached.compressed_size) * 100 / cached.original_size)
                        as u32
                } else {
                    0
                };

            Ok(Some(CompressionEstimate {
                original_size: cached.original_size,
                estimated_size: cached.compressed_size,
                savings_percent,
            }))
        }
        Some(None) => {
            // Still compressing
            Ok(None)
        }
        None => {
            // Not in cache
            Err("File not in compression cache".to_string())
        }
    }
}

/// Clear the compression cache for a file (called on cancel)
#[tauri::command]
pub async fn clear_compression_cache(file_path: String) -> Result<(), String> {
    // Clear compression cache
    let mut cache = COMPRESSION_CACHE.lock().await;
    cache.remove(&file_path);
    drop(cache);

    // Also clear Android file cache
    let mut android_cache = ANDROID_FILE_CACHE.lock().unwrap();
    android_cache.remove(&file_path);

    Ok(())
}

/// Send a file using the cached compressed version if available
#[tauri::command]
pub async fn send_cached_compressed_file(
    receiver: String,
    replied_to: String,
    file_path: String,
) -> Result<bool, String> {
    crate::session::heartbeat();
    // Minimum savings threshold (10%) - if compression doesn't save at least this much, send original
    const MIN_SAVINGS_PERCENT: u64 = 10;

    // First check if compression is complete or still in progress
    let status = {
        let cache = COMPRESSION_CACHE.lock().await;
        cache.get(&file_path).cloned()
    };

    match status {
        Some(Some(compressed)) => {
            // Compression complete - remove from cache
            {
                let mut cache = COMPRESSION_CACHE.lock().await;
                cache.remove(&file_path);
            }

            // Check if compression provides significant savings
            let savings_percent = if compressed.original_size > 0
                && compressed.compressed_size < compressed.original_size
            {
                ((compressed.original_size - compressed.compressed_size) * 100)
                    / compressed.original_size
            } else {
                0 // No savings or compression made it bigger
            };

            if savings_percent >= MIN_SAVINGS_PERCENT {
                // Compression provides significant savings - send compressed
                let attachment_file = AttachmentFile {
                    bytes: compressed.bytes,
                    extension: compressed.extension,
                    img_meta: compressed.img_meta,
                    file_name: None,
                };
                message(
                    receiver,
                    String::new(),
                    replied_to,
                    Some(attachment_file),
                    None,
                )
                .await
            } else {
                // No significant savings - send original file
                file_message(receiver, replied_to, file_path).await
            }
        }
        Some(None) => {
            // Still compressing - wait for it
            loop {
                tokio::time::sleep(tokio::time::Duration::from_millis(100)).await;
                let cache = COMPRESSION_CACHE.lock().await;
                match cache.get(&file_path) {
                    Some(Some(_)) => break,
                    Some(None) => continue,
                    None => {
                        // Cache was cleared - fall back to compressing now
                        drop(cache);
                        return file_message_compressed(receiver, replied_to, file_path).await;
                    }
                }
            }

            // Now get the result
            let cached = {
                let mut cache = COMPRESSION_CACHE.lock().await;
                cache.remove(&file_path)
            };

            if let Some(Some(compressed)) = cached {
                // Check if compression provides significant savings
                let savings_percent = if compressed.original_size > 0
                    && compressed.compressed_size < compressed.original_size
                {
                    ((compressed.original_size - compressed.compressed_size) * 100)
                        / compressed.original_size
                } else {
                    0 // No savings or compression made it bigger
                };

                if savings_percent >= MIN_SAVINGS_PERCENT {
                    // Compression provides significant savings - send compressed
                    let attachment_file = AttachmentFile {
                        bytes: compressed.bytes,
                        extension: compressed.extension,
                        img_meta: compressed.img_meta,
                        file_name: None,
                    };
                    message(
                        receiver,
                        String::new(),
                        replied_to,
                        Some(attachment_file),
                        None,
                    )
                    .await
                } else {
                    // No significant savings - send original file
                    file_message(receiver, replied_to, file_path).await
                }
            } else {
                Err("Failed to get compressed image".to_string())
            }
        }
        None => {
            // Not in cache, compress now
            file_message_compressed(receiver, replied_to, file_path).await
        }
    }
}

/// Internal function to compress an image and return cached data
fn compress_image_internal(file_path: &str) -> Result<CachedCompressedImage, String> {
    #[cfg(not(target_os = "android"))]
    {
        let path = std::path::Path::new(file_path);

        if !path.exists() {
            return Err(format!("File does not exist: {}", file_path));
        }

        // Get extension early to check if it's a GIF
        let extension = file_path.rsplit('.').next().unwrap_or("").to_lowercase();

        // Read file bytes
        let bytes = std::fs::read(file_path).map_err(|e| format!("Failed to read file: {}", e))?;

        let original_size = bytes.len() as u64;

        // For GIFs, skip compression entirely to preserve animation
        // Just decode first frame for blurhash, then return original bytes
        if extension == "gif" {
            // Decode just to get dimensions and generate blurhash from first frame
            let img = ::image::load_from_memory(&bytes)
                .map_err(|e| format!("Failed to decode GIF: {}", e))?;

            let (width, height) = (img.width(), img.height());
            let rgba_img = img.to_rgba8();

            let img_meta =
                crate::util::generate_blurhash_from_rgba(rgba_img.as_raw(), width, height).map(
                    |blurhash| ImageMetadata {
                        blurhash,
                        width,
                        height,
                    },
                );

            // Return original bytes unchanged to preserve animation
            return Ok(CachedCompressedImage {
                bytes,
                extension: "gif".to_string(),
                img_meta,
                original_size,
                compressed_size: original_size, // Same size, no compression
            });
        }

        // Try to load and decode the image
        let img = ::image::load_from_memory(&bytes)
            .map_err(|e| format!("Failed to decode image: {}", e))?;

        // Determine target dimensions (max 1920px on longest side)
        let (width, height) = (img.width(), img.height());
        let max_dimension = 1920u32;

        let (new_width, new_height) = if width > max_dimension || height > max_dimension {
            if width > height {
                let ratio = max_dimension as f32 / width as f32;
                (max_dimension, (height as f32 * ratio) as u32)
            } else {
                let ratio = max_dimension as f32 / height as f32;
                ((width as f32 * ratio) as u32, max_dimension)
            }
        } else {
            (width, height)
        };

        // Resize if needed
        let resized_img = if new_width != width || new_height != height {
            img.resize(
                new_width,
                new_height,
                ::image::imageops::FilterType::Lanczos3,
            )
        } else {
            img
        };

        let rgba_img = resized_img.to_rgba8();
        let actual_width = rgba_img.width();
        let actual_height = rgba_img.height();

        // Check if image has alpha transparency
        let has_alpha = crate::util::has_alpha_transparency(rgba_img.as_raw());

        let mut compressed_bytes = Vec::new();
        let extension: String;

        if has_alpha {
            // Encode to PNG to preserve transparency with best compression
            let encoder = ::image::codecs::png::PngEncoder::new_with_quality(
                &mut compressed_bytes,
                ::image::codecs::png::CompressionType::Best,
                ::image::codecs::png::FilterType::Adaptive,
            );
            encoder
                .write_image(
                    rgba_img.as_raw(),
                    actual_width,
                    actual_height,
                    ::image::ExtendedColorType::Rgba8,
                )
                .map_err(|e| format!("Failed to encode PNG: {}", e))?;
            extension = "png".to_string();
        } else {
            // Convert to RGB for JPEG (no alpha needed)
            let mut cursor = std::io::Cursor::new(&mut compressed_bytes);
            let rgb_img = resized_img.to_rgb8();
            let mut encoder = ::image::codecs::jpeg::JpegEncoder::new_with_quality(&mut cursor, 85);
            encoder
                .encode(
                    rgb_img.as_raw(),
                    actual_width,
                    actual_height,
                    ::image::ExtendedColorType::Rgb8.into(),
                )
                .map_err(|e| format!("Failed to encode JPEG: {}", e))?;
            extension = "jpg".to_string();
        }

        let img_meta = crate::util::generate_blurhash_from_rgba(
            rgba_img.as_raw(),
            actual_width,
            actual_height,
        )
        .map(|blurhash| ImageMetadata {
            blurhash,
            width: actual_width,
            height: actual_height,
        });

        let compressed_size = compressed_bytes.len() as u64;

        Ok(CachedCompressedImage {
            bytes: compressed_bytes,
            extension,
            img_meta,
            original_size,
            compressed_size,
        })
    }
    #[cfg(target_os = "android")]
    {
        // First check if we have cached bytes for this URI
        let (bytes, extension) = {
            let cache = ANDROID_FILE_CACHE.lock().unwrap();
            if let Some((cached_bytes, ext, _, _)) = cache.get(file_path) {
                (cached_bytes.clone(), ext.clone())
            } else {
                drop(cache);
                // Fall back to reading directly (may fail if permission expired)
                filesystem::read_android_uri_bytes(file_path.to_string())?
            }
        };
        let original_size = bytes.len() as u64;

        // For GIFs, skip compression entirely to preserve animation
        if extension == "gif" {
            let img = ::image::load_from_memory(&bytes)
                .map_err(|e| format!("Failed to decode GIF: {}", e))?;

            let (width, height) = (img.width(), img.height());
            let rgba_img = img.to_rgba8();

            let img_meta =
                crate::util::generate_blurhash_from_rgba(rgba_img.as_raw(), width, height).map(
                    |blurhash| ImageMetadata {
                        blurhash,
                        width,
                        height,
                    },
                );

            return Ok(CachedCompressedImage {
                bytes,
                extension: "gif".to_string(),
                img_meta,
                original_size,
                compressed_size: original_size,
            });
        }

        // Try to load and decode the image
        let img = ::image::load_from_memory(&bytes)
            .map_err(|e| format!("Failed to decode image: {}", e))?;

        // Determine target dimensions (max 1920px on longest side)
        let (width, height) = (img.width(), img.height());
        let max_dimension = 1920u32;

        let (new_width, new_height) = if width > max_dimension || height > max_dimension {
            if width > height {
                let ratio = max_dimension as f32 / width as f32;
                (max_dimension, (height as f32 * ratio) as u32)
            } else {
                let ratio = max_dimension as f32 / height as f32;
                ((width as f32 * ratio) as u32, max_dimension)
            }
        } else {
            (width, height)
        };

        // Resize if needed
        let resized_img = if new_width != width || new_height != height {
            img.resize(
                new_width,
                new_height,
                ::image::imageops::FilterType::Lanczos3,
            )
        } else {
            img
        };

        let rgba_img = resized_img.to_rgba8();
        let actual_width = rgba_img.width();
        let actual_height = rgba_img.height();

        // Check if image has alpha transparency
        let has_alpha = crate::util::has_alpha_transparency(rgba_img.as_raw());

        let mut compressed_bytes = Vec::new();
        let extension: String;

        if has_alpha {
            // Encode to PNG to preserve transparency with best compression
            let encoder = ::image::codecs::png::PngEncoder::new_with_quality(
                &mut compressed_bytes,
                ::image::codecs::png::CompressionType::Best,
                ::image::codecs::png::FilterType::Adaptive,
            );
            encoder
                .write_image(
                    rgba_img.as_raw(),
                    actual_width,
                    actual_height,
                    ::image::ExtendedColorType::Rgba8,
                )
                .map_err(|e| format!("Failed to encode PNG: {}", e))?;
            extension = "png".to_string();
        } else {
            // Convert to RGB for JPEG (no alpha needed)
            let mut cursor = std::io::Cursor::new(&mut compressed_bytes);
            let rgb_img = resized_img.to_rgb8();
            let mut encoder = ::image::codecs::jpeg::JpegEncoder::new_with_quality(&mut cursor, 85);
            encoder
                .encode(
                    rgb_img.as_raw(),
                    actual_width,
                    actual_height,
                    ::image::ExtendedColorType::Rgb8.into(),
                )
                .map_err(|e| format!("Failed to encode JPEG: {}", e))?;
            extension = "jpg".to_string();
        }

        let img_meta = crate::util::generate_blurhash_from_rgba(
            rgba_img.as_raw(),
            actual_width,
            actual_height,
        )
        .map(|blurhash| ImageMetadata {
            blurhash,
            width: actual_width,
            height: actual_height,
        });

        let compressed_size = compressed_bytes.len() as u64;

        Ok(CachedCompressedImage {
            bytes: compressed_bytes,
            extension,
            img_meta,
            original_size,
            compressed_size,
        })
    }
}

/// Protocol-agnostic reaction function that works for both DMs and Group Chats
#[tauri::command]
pub async fn react_to_message(
    reference_id: String,
    chat_id: String,
    emoji: String,
) -> Result<bool, String> {
    crate::session::heartbeat();
    use crate::chat::ChatType;

    let client = get_nostr_client().expect("Nostr client not initialized");
    let signer = client.signer().await.map_err(|e| e.to_string())?;
    let my_public_key = signer.get_public_key().await.map_err(|e| e.to_string())?;

    // Determine chat type
    let state = STATE.lock().await;
    let chat = state
        .chats
        .iter()
        .find(|c| c.id == chat_id)
        .ok_or_else(|| "Chat not found".to_string())?;
    let chat_type = chat.chat_type.clone();
    drop(state);

    match chat_type {
        ChatType::DirectMessage => {
            // For DMs, send gift-wrapped reaction
            let reference_event = EventId::from_hex(&reference_id).map_err(|e| e.to_string())?;
            let receiver_pubkey = PublicKey::from_bech32(&chat_id).map_err(|e| e.to_string())?;

            // Build NIP-25 Reaction rumor
            let rumor = EventBuilder::reaction(
                nip25::ReactionTarget {
                    event_id: reference_event,
                    public_key: receiver_pubkey,
                    coordinate: None,
                    kind: Some(Kind::PrivateDirectMessage),
                    relay_hint: None,
                },
                &emoji,
            )
            .build(my_public_key);
            let rumor_id = rumor.id.ok_or("Failed to get rumor ID")?.to_hex();

            // Send reaction to the receiver (trusted relays, same retry as text DMs)
            gift_wrap_dm_to_trusted_with_retry(&client, &receiver_pubkey, rumor.clone())
                .await
                .map_err(|e| {
                    if e == DM_NO_ACK_ERROR {
                        "no trusted relay acknowledged the reaction".to_string()
                    } else {
                        e
                    }
                })?;

            // Self-wrap for recovery (best-effort)
            let _ = gift_wrap_dm_to_trusted(&client, &my_public_key, rumor).await;

            // Add reaction to local state
            let reaction = Reaction {
                id: rumor_id,
                reference_id: reference_id.clone(),
                author_id: my_public_key.to_bech32().map_err(|e| e.to_string())?,
                emoji,
            };

            let mut state = STATE.lock().await;
            if let Some(chat) = state.chats.iter_mut().find(|c| c.has_participant(&chat_id)) {
                if let Some(msg) = chat.messages.iter_mut().find(|m| m.id == reference_id) {
                    let was_added = msg.add_reaction(reaction, Some(&chat_id));

                    if was_added {
                        // Save the updated message to database
                        if let Some(handle) = TAURI_APP.get() {
                            let updated_message = msg.clone();
                            let chat_id = chat.id.clone();
                            drop(state); // Release lock before async operation
                            let _ =
                                crate::db::save_message(handle.clone(), &chat_id, &updated_message)
                                    .await;
                            return Ok(true);
                        }
                    }

                    return Ok(was_added);
                }
            }

            Ok(false)
        }
        ChatType::PublicChannel => Err("This channel does not support reactions".to_string()),
        ChatType::MlsGroup => {
            // For group chats, send reaction through MLS
            let reference_event = EventId::from_hex(&reference_id).map_err(|e| e.to_string())?;

            // Build reaction rumor manually (simpler than using the builder for group chats)
            let rumor = EventBuilder::new(Kind::Reaction, &emoji)
                .tag(Tag::event(reference_event))
                .build(my_public_key);
            let rumor_id = rumor.id.ok_or("Failed to get rumor ID")?.to_hex();

            // Send through MLS
            crate::mls::send_mls_message(&chat_id, rumor, None).await?;

            // Add reaction to local state
            let reaction = Reaction {
                id: rumor_id,
                reference_id: reference_id.clone(),
                author_id: my_public_key.to_bech32().map_err(|e| e.to_string())?,
                emoji,
            };

            let mut state = STATE.lock().await;
            if let Some(chat) = state.chats.iter_mut().find(|c| c.id == chat_id) {
                if let Some(msg) = chat.messages.iter_mut().find(|m| m.id == reference_id) {
                    let was_added = msg.add_reaction(reaction, Some(&chat_id));

                    if was_added {
                        // Save the updated message to database
                        if let Some(handle) = TAURI_APP.get() {
                            let updated_message = msg.clone();
                            let chat_id_clone = chat.id.clone();
                            drop(state); // Release lock before async operation
                            let _ = crate::db::save_message(
                                handle.clone(),
                                &chat_id_clone,
                                &updated_message,
                            )
                            .await;
                            return Ok(true);
                        }
                    }

                    return Ok(was_added);
                }
            }

            Ok(false)
        }
    }
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) struct PreviewFetchCandidate {
    pub fetch_url: String,
    pub stored_url: String,
}

struct HttpUrlParts<'a> {
    scheme: String,
    host: String,
    port: u16,
    path: String,
    query: Option<&'a str>,
    fragment: Option<&'a str>,
}

fn raw_query_fragment(raw: &str) -> (Option<&str>, Option<&str>) {
    let hash = raw.find('#');
    let before = match hash {
        Some(i) => &raw[..i],
        None => raw,
    };
    let fragment = hash.map(|i| &raw[i + 1..]);
    let query = before.find('?').map(|i| &before[i + 1..]);
    (query, fragment)
}

fn form_pairs(section: &str) -> Vec<(&str, &str)> {
    if section.is_empty() {
        return Vec::new();
    }
    section
        .split('&')
        .filter(|part| !part.is_empty())
        .map(|part| match part.split_once('=') {
            Some((name, value)) => (name, value),
            None => (part, ""),
        })
        .collect()
}

fn pairs_are_subset(candidate: &[(&str, &str)], stored: &[(&str, &str)]) -> bool {
    candidate.iter().all(|pair| stored.contains(pair))
}

fn parse_http_url(raw: &str) -> Option<HttpUrlParts<'_>> {
    let parsed = url::Url::parse(raw).ok()?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return None;
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return None;
    }
    let host = parsed.host_str()?.to_ascii_lowercase();
    let port = parsed.port_or_known_default()?;
    let path = parsed.path().to_string();
    let (query, fragment) = raw_query_fragment(raw);
    Some(HttpUrlParts {
        scheme: parsed.scheme().to_string(),
        host,
        port,
        path,
        query,
        fragment,
    })
}

fn fragments_compatible(stored: Option<&str>, candidate: Option<&str>) -> bool {
    let stored = stored.unwrap_or("");
    let candidate = candidate.unwrap_or("");
    // Dropping the whole fragment is always a strip.
    if candidate.is_empty() {
        return true;
    }
    let stored_form = stored.contains('=');
    let candidate_form = candidate.contains('=');
    if !stored_form && !candidate_form {
        return stored == candidate;
    }
    if !stored_form {
        return false;
    }
    if !candidate_form {
        return candidate.is_empty();
    }
    pairs_are_subset(&form_pairs(candidate), &form_pairs(stored))
}

/// Keep a caller URL only when it is a stored https URL with query or fragment pairs removed.
/// The fetch never carries the fragment or a secret-named query pair.
pub(crate) fn select_preview_fetch_candidates(
    stored_text: &str,
    requested: Option<&[String]>,
) -> Vec<PreviewFetchCandidate> {
    let Some(requested) = requested else {
        return Vec::new();
    };
    if requested.is_empty() {
        return Vec::new();
    }
    let stored_urls = util::extract_https_urls(stored_text);
    let stored_parts: Vec<Option<HttpUrlParts<'_>>> =
        stored_urls.iter().map(|url| parse_http_url(url)).collect();

    let mut out = Vec::new();
    for candidate_url in requested {
        let Some(candidate) = parse_http_url(candidate_url) else {
            continue;
        };
        let mut best: Option<(usize, &str)> = None;
        for (stored_url, parts) in stored_urls.iter().zip(stored_parts.iter()) {
            let Some(stored) = parts else {
                continue;
            };
            if candidate.scheme != stored.scheme
                || candidate.host != stored.host
                || candidate.port != stored.port
                || candidate.path != stored.path
            {
                continue;
            }
            if !pairs_are_subset(
                &form_pairs(candidate.query.unwrap_or("")),
                &form_pairs(stored.query.unwrap_or("")),
            ) {
                continue;
            }
            if !fragments_compatible(stored.fragment, candidate.fragment) {
                continue;
            }
            let extra = form_pairs(stored.query.unwrap_or("")).len()
                + form_pairs(stored.fragment.unwrap_or("")).len();
            let kept = form_pairs(candidate.query.unwrap_or("")).len()
                + form_pairs(candidate.fragment.unwrap_or("")).len();
            let extra = extra.saturating_sub(kept);
            match best {
                Some((best_extra, _)) if best_extra <= extra => {}
                _ => best = Some((extra, stored_url.as_str())),
            }
        }
        if let Some((_, stored_url)) = best {
            out.push(PreviewFetchCandidate {
                fetch_url: crate::url_secrets::strip_fetch_secrets(candidate_url),
                stored_url: crate::url_secrets::strip_fetch_secrets(stored_url),
            });
        }
    }
    out
}

/// When the page has no og:url of its own, remember the pre-strip stored URL.
pub(crate) fn preview_og_url_fallback(
    fetched_og_url: Option<String>,
    fetch_url: &str,
    stored_url: &str,
) -> Option<String> {
    match fetched_og_url {
        Some(og) if og == fetch_url && fetch_url != stored_url => Some(stored_url.to_string()),
        other => other,
    }
}

#[tauri::command]
pub async fn fetch_msg_metadata(
    chat_id: String,
    msg_id: String,
    urls: Option<Vec<String>>,
) -> bool {
    // Find the message we're extracting metadata from
    let text = {
        let mut state = STATE.lock().await;
        let message = state
            .chats
            .iter_mut()
            .find(|chat| chat.id == chat_id)
            .and_then(|chat| chat.messages.iter_mut().find(|m| m.id == msg_id));

        // Message might not be in backend state (e.g., loaded via get_messages_around_id)
        match message {
            Some(msg) => msg.content.clone(),
            None => return false,
        }
    };

    const MAX_URLS_TO_TRY: usize = 3;
    let candidates = select_preview_fetch_candidates(text.as_str(), urls.as_deref());
    if candidates.is_empty() {
        return false;
    }

    for candidate in candidates.into_iter().take(MAX_URLS_TO_TRY) {
        match net::fetch_site_metadata(&candidate.fetch_url).await {
            Ok(metadata) => {
                let mut metadata = metadata;
                metadata.og_url = preview_og_url_fallback(
                    metadata.og_url,
                    &candidate.fetch_url,
                    &candidate.stored_url,
                );
                let has_content = metadata.og_title.is_some()
                    || metadata.og_description.is_some()
                    || metadata.og_image.is_some()
                    || metadata.title.is_some()
                    || metadata.description.is_some();

                // Extracted metadata!
                if has_content {
                    let handle = TAURI_APP.get().unwrap();

                    // Cache the preview image/favicon through the backend's
                    // Tor-aware client only while Tor routing is enabled --
                    // rendering the raw remote URL as `<img src>` fetches it
                    // through the webview's own network stack, bypassing the
                    // SOCKS proxy entirely. When Tor is off this is skipped
                    // so link previews keep working exactly as before (the
                    // webview fetches the remote URL directly).
                    if crate::net_transport::is_enabled() {
                        if let Some(img_url) = metadata.og_image.clone() {
                            if let CacheResult::Cached(path) | CacheResult::AlreadyCached(path) =
                                image_cache::cache_image(handle, &img_url, ImageType::LinkPreview)
                                    .await
                            {
                                metadata.og_image_cached = Some(path);
                            }
                        }
                        if let Some(favicon_url) = metadata.favicon.clone() {
                            if let CacheResult::Cached(path) | CacheResult::AlreadyCached(path) =
                                image_cache::cache_image(
                                    handle,
                                    &favicon_url,
                                    ImageType::LinkPreview,
                                )
                                .await
                            {
                                metadata.favicon_cached = Some(path);
                            }
                        }
                    }

                    // Re-fetch the message and add our metadata
                    let mut state = STATE.lock().await;
                    let msg = state
                        .chats
                        .iter_mut()
                        .find(|chat| chat.id == chat_id)
                        .and_then(|chat| chat.messages.iter_mut().find(|m| m.id == msg_id))
                        .unwrap();
                    msg.preview_metadata = Some(metadata);

                    // Update the renderer
                    handle
                        .emit(
                            "message_update",
                            serde_json::json!({
                                "old_id": &msg_id,
                                "message": &msg,
                                "chat_id": &chat_id
                            }),
                        )
                        .unwrap();

                    // Persist the preview metadata to the DB. The event row already exists
                    // (saved when the message was sent), so a plain save_message would be a
                    // silent INSERT OR IGNORE no-op; update the tags directly instead.
                    let preview = msg.preview_metadata.clone();
                    drop(state); // Release lock before the DB operation
                    if let Some(preview) = preview {
                        let _ = crate::db::save_link_preview_metadata(handle, &msg_id, &preview);
                    }
                    return true;
                }
            }
            Err(_) => continue,
        }
    }
    false
}

/// Forward an attachment from one message to a different chat
/// This is used for "Play & Invite" functionality in Mini Apps
/// Returns the new message ID if successful
#[tauri::command]
pub async fn forward_attachment(
    source_msg_id: String,
    source_attachment_id: String,
    target_chat_id: String,
) -> Result<String, String> {
    crate::session::heartbeat();
    // Find the source message and attachment
    let attachment_path = {
        let state = STATE.lock().await;

        // Search through all chats to find the message
        let mut found_path: Option<String> = None;
        for chat in &state.chats {
            if let Some(msg) = chat.messages.iter().find(|m| m.id == source_msg_id) {
                // Find the attachment in the message
                if let Some(attachment) = msg
                    .attachments
                    .iter()
                    .find(|a| a.id == source_attachment_id)
                {
                    if !attachment.path.is_empty() && attachment.downloaded {
                        found_path = Some(attachment.path.clone());
                    }
                }
                break;
            }
        }

        found_path.ok_or_else(|| "Attachment not found or not downloaded".to_string())?
    };

    // Verify the file exists
    if !std::path::Path::new(&attachment_path).exists() {
        return Err("Attachment file not found on disk".to_string());
    }

    // Send the file to the target chat using the existing file_message function
    // The hash-based reuse will automatically avoid re-uploading
    file_message(target_chat_id, String::new(), attachment_path).await?;

    // Return success - the new message ID will be emitted via the normal message flow
    Ok("forwarded".to_string())
}

fn build_edit_rumor(
    reference_event: EventId,
    content: &str,
    author: PublicKey,
    at_ms: u64,
) -> UnsignedEvent {
    EventBuilder::new(
        Kind::from_u16(crate::stored_event::event_kind::MESSAGE_EDIT),
        content,
    )
    .tag(Tag::event(reference_event))
    .tag(nostr_tags::custom_tag("ms", [(at_ms % 1000).to_string()]))
    .custom_created_at(Timestamp::from_secs(at_ms / 1000))
    .build(author)
}

/// Edit a message by sending an edit event
/// Returns the edit event ID if successful
#[tauri::command]
pub async fn edit_message(
    message_id: String,
    chat_id: String,
    new_content: String,
) -> Result<String, String> {
    crate::session::heartbeat();
    use crate::chat::ChatType;
    use crate::stored_event::event_kind;

    let client = get_nostr_client().expect("Nostr client not initialized");
    let signer = client.signer().await.map_err(|e| e.to_string())?;
    let my_public_key = signer.get_public_key().await.map_err(|e| e.to_string())?;
    let my_npub = my_public_key.to_bech32().map_err(|e| e.to_string())?;

    // Resolve the chat and check the target is our own text message
    let (chat_type, db_chat_id, original) = {
        let state = STATE.lock().await;
        let chat = state
            .chats
            .iter()
            .find(|c| c.id == chat_id)
            .ok_or_else(|| "Chat not found".to_string())?;
        let original = chat
            .messages
            .iter()
            .find(|m| m.id == message_id)
            .cloned()
            .ok_or_else(|| "Message not found".to_string())?;

        let handle = TAURI_APP.get().ok_or("App handle not available")?;
        let db_chat_id = crate::db::get_chat_id_by_identifier(handle, &chat_id)?;

        (chat.chat_type.clone(), db_chat_id, original)
    };

    // Capture our own first receipt before transport; ACK latency does not
    // change when this device first saw the edit.
    let edited_at_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis() as u64;
    let reference_event = EventId::from_hex(&message_id).map_err(|e| e.to_string())?;
    let rumor = build_edit_rumor(reference_event, &new_content, my_public_key, edited_at_ms);
    let edit_id = rumor.id.ok_or("Failed to get edit rumor ID")?.to_hex();
    validate_own_edit(&original, &new_content, edited_at_ms)?;
    let mut edit_event = crate::StoredEventBuilder::new()
        .id(edit_id.clone())
        .kind(event_kind::MESSAGE_EDIT)
        .content(new_content.clone())
        .reference_id(Some(message_id.clone()))
        .created_at(rumor.created_at.as_secs())
        .tags(
            rumor
                .tags
                .iter()
                .map(|tag| tag.as_slice().to_vec())
                .collect(),
        )
        .mine(true)
        .npub(Some(my_npub))
        .build();
    edit_event.chat_id = db_chat_id;
    edit_event.received_at = edited_at_ms;
    let handle = TAURI_APP.get().ok_or("App handle not available")?;
    if !crate::db::edit_is_authorized_before_save(handle, &edit_event)? {
        return Err(EDIT_WINDOW_CLOSED_ERROR.to_string());
    }

    match chat_type {
        ChatType::DirectMessage => {
            // For DMs, send gift-wrapped edit
            let receiver_pubkey = PublicKey::from_bech32(&chat_id).map_err(|e| e.to_string())?;

            // Send edit to the receiver (trusted relays, same retry as text DMs)
            gift_wrap_dm_to_trusted_with_retry(&client, &receiver_pubkey, rumor.clone())
                .await
                .map_err(|e| {
                    if e == DM_NO_ACK_ERROR {
                        "no trusted relay acknowledged the edit".to_string()
                    } else {
                        e
                    }
                })?;

            // Self-wrap for recovery (best-effort)
            let _ = gift_wrap_dm_to_trusted(&client, &my_public_key, rumor).await;
        }
        ChatType::PublicChannel => {
            return Err("This channel does not support edits".to_string());
        }
        ChatType::MlsGroup => {
            // For group chats, send edit through MLS
            crate::mls::send_mls_message(&chat_id, rumor, None).await?;
        }
    }

    crate::db::save_event(handle, &edit_event).await?;
    if !crate::db::saved_edit_is_authorized(handle, &edit_id)? {
        return Err(EDIT_WINDOW_CLOSED_ERROR.to_string());
    }

    // Update local state
    {
        let mut state = STATE.lock().await;
        if let Some(chat) = state.chats.iter_mut().find(|c| c.id == chat_id) {
            if let Some(msg) = chat.messages.iter_mut().find(|m| m.id == message_id) {
                if !msg.apply_edit(&edit_id, new_content, edited_at_ms) {
                    return Ok(edit_id);
                }

                // Clear preview metadata (URL may have changed or been removed)
                msg.preview_metadata = None;

                // Emit update to frontend
                if let Some(handle) = TAURI_APP.get() {
                    handle
                        .emit(
                            "message_update",
                            serde_json::json!({
                                "old_id": &message_id,
                                "message": &msg,
                                "chat_id": &chat_id
                            }),
                        )
                        .ok();
                }
            }
        }
    }

    if chat_id.starts_with("npub1") {
        if let Some(handle) = TAURI_APP.get() {
            if let Err(e) = crate::db::recompute_dm_row_preview(handle, &chat_id).await {
                eprintln!("[DM] row preview edit: {}", e);
            }
        }
    }

    Ok(edit_id)
}

const MENTION_ENVELOPE_KIND: &str = "pacto.mentions.envelope.v1";

#[derive(serde::Deserialize)]
struct MentionNotificationEnvelope {
    kind: String,
    body: String,
}

/// Extracts the plain-text body from a @mention envelope so that OS notifications
/// display readable text instead of the JSON envelope.
pub fn extract_mention_notification_body(content: &str) -> String {
    if let Ok(envelope) = serde_json::from_str::<MentionNotificationEnvelope>(content) {
        if envelope.kind == MENTION_ENVELOPE_KIND {
            return envelope.body;
        }
    }
    content.to_string()
}

#[derive(serde::Deserialize)]
struct MentionTarget {
    npub: String,
}

/// Deliberately separate from `MentionNotificationEnvelope`: a malformed
/// `mentions` value (wrong type, not just absent) must never break body
/// extraction above, so mention matching parses its own narrower view of
/// the envelope rather than widening the shared struct.
#[derive(serde::Deserialize)]
struct MentionEnvelopeMentions {
    kind: String,
    #[serde(default)]
    mentions: Vec<MentionTarget>,
}

/// True when the @mention envelope in `content` names `member_npub` as a
/// target. Plain text, a different envelope kind, or malformed JSON all
/// resolve to no match rather than an error (KTD3) — the caller has no
/// recovery path for a badly-formed message beyond treating it as unmentioned.
pub fn envelope_names_npub(content: &str, member_npub: &str) -> bool {
    match serde_json::from_str::<MentionEnvelopeMentions>(content) {
        Ok(envelope) if envelope.kind == MENTION_ENVELOPE_KIND => {
            envelope.mentions.iter().any(|m| m.npub == member_npub)
        }
        _ => false,
    }
}

#[cfg(test)]
mod dm_gift_wrap_target_tests {
    use super::{
        dm_gift_wrap_output_ok, filter_trusted_relays_in_pool, retry_dm_publish, DmPublishError,
        DM_NO_ACK_ERROR,
    };
    use nostr_sdk::prelude::*;
    use std::collections::{HashMap, HashSet};
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::time::Duration;

    fn url(s: &str) -> RelayUrl {
        RelayUrl::parse(s).unwrap()
    }

    fn output_with(
        success: HashSet<RelayUrl>,
        failed: HashMap<RelayUrl, String>,
    ) -> Output<EventId> {
        Output {
            val: EventId::all_zeros(),
            success,
            failed,
        }
    }

    #[test]
    fn ok_when_at_least_one_relay_acked() {
        let mut success = HashSet::new();
        success.insert(url("wss://jskitty.cat/nostr"));
        assert!(dm_gift_wrap_output_ok(&output_with(
            success,
            HashMap::new()
        )));
    }

    #[test]
    fn not_ok_when_no_relay_acked() {
        let mut failed = HashMap::new();
        failed.insert(url("wss://relay.damus.io"), "timeout".to_string());
        assert!(!dm_gift_wrap_output_ok(&output_with(
            HashSet::new(),
            failed
        )));
    }

    #[test]
    fn intersection_keeps_only_pool_members() {
        let trusted = vec![
            url("wss://jskitty.cat/nostr"),
            url("wss://asia.vectorapp.io/nostr"),
            url("wss://nostr.computingcache.com"),
        ];
        let mut pool: HashMap<RelayUrl, ()> = HashMap::new();
        pool.insert(url("wss://asia.vectorapp.io/nostr"), ());
        pool.insert(url("wss://relay.damus.io"), ());
        let targets = filter_trusted_relays_in_pool(&trusted, &pool);
        assert_eq!(targets, vec![url("wss://asia.vectorapp.io/nostr")]);
    }

    #[test]
    fn intersection_empty_when_no_trusted_in_pool() {
        let trusted = vec![url("wss://jskitty.cat/nostr")];
        let mut pool: HashMap<RelayUrl, ()> = HashMap::new();
        pool.insert(url("wss://relay.damus.io"), ());
        assert!(filter_trusted_relays_in_pool(&trusted, &pool).is_empty());
    }

    fn acked() -> Output<EventId> {
        let mut success = HashSet::new();
        success.insert(url("wss://jskitty.cat/nostr"));
        output_with(success, HashMap::new())
    }

    async fn run_retry(
        max_attempts: u32,
        mut results: Vec<Result<Output<EventId>, DmPublishError>>,
    ) -> (Result<Output<EventId>, String>, usize) {
        let calls = AtomicUsize::new(0);
        results.reverse();
        let results = std::sync::Mutex::new(results);
        let out = retry_dm_publish(max_attempts, Duration::ZERO, || {
            calls.fetch_add(1, Ordering::SeqCst);
            let next = results
                .lock()
                .unwrap()
                .pop()
                .expect("unexpected extra attempt");
            async move { next }
        })
        .await;
        (out, calls.load(Ordering::SeqCst))
    }

    #[tokio::test]
    async fn empty_trusted_pool_fails_on_first_attempt() {
        let (out, calls) = run_retry(12, vec![Err(DmPublishError::NoTrustedRelayInPool)]).await;
        assert_eq!(calls, 1);
        assert_eq!(
            out.unwrap_err(),
            "no trusted relays available in the relay pool"
        );
    }

    #[tokio::test]
    async fn empty_trusted_pool_after_transient_error_stops_retrying() {
        let (out, calls) = run_retry(
            12,
            vec![
                Err(DmPublishError::Send("timeout".to_string())),
                Err(DmPublishError::NoTrustedRelayInPool),
            ],
        )
        .await;
        assert_eq!(calls, 2);
        assert!(out.is_err());
    }

    #[tokio::test]
    async fn transient_errors_retry_until_ack() {
        let (out, calls) = run_retry(
            12,
            vec![
                Err(DmPublishError::Send("timeout".to_string())),
                Ok(output_with(HashSet::new(), HashMap::new())),
                Ok(acked()),
            ],
        )
        .await;
        assert_eq!(calls, 3);
        assert!(out.is_ok());
    }

    #[tokio::test]
    async fn no_ack_exhausts_attempts() {
        let (out, calls) = run_retry(
            2,
            vec![
                Ok(output_with(HashSet::new(), HashMap::new())),
                Ok(output_with(HashSet::new(), HashMap::new())),
            ],
        )
        .await;
        assert_eq!(calls, 2);
        assert_eq!(out.unwrap_err(), DM_NO_ACK_ERROR);
    }
}

#[cfg(test)]
mod extract_mention_notification_body_tests {
    use super::extract_mention_notification_body;

    #[test]
    fn valid_envelope_returns_body() {
        let content = r#"{"kind":"pacto.mentions.envelope.v1","body":"hello team"}"#;
        assert_eq!(extract_mention_notification_body(content), "hello team");
    }

    #[test]
    fn plain_text_returns_original() {
        let content = "hello team";
        assert_eq!(extract_mention_notification_body(content), "hello team");
    }

    #[test]
    fn wrong_kind_returns_original() {
        let content = r#"{"kind":"pacto.other.envelope.v1","body":"hello team"}"#;
        assert_eq!(extract_mention_notification_body(content), content);
    }

    #[test]
    fn malformed_mentions_content_does_not_fail_or_read_mentions() {
        let content =
            r#"{"kind":"pacto.mentions.envelope.v1","body":"hello","mentions":"invalid"}"#;
        assert_eq!(extract_mention_notification_body(content), "hello");
    }

    #[test]
    fn malformed_json_returns_original() {
        let content = "not { valid json";
        assert_eq!(extract_mention_notification_body(content), content);
    }
}

#[cfg(test)]
mod envelope_names_npub_tests {
    use super::envelope_names_npub;

    #[test]
    fn matches_when_envelope_names_the_member() {
        let content = r#"{"kind":"pacto.mentions.envelope.v1","body":"hi","mentions":[{"npub":"npub1me","alias":"me"},{"npub":"npub1other","alias":"other"}]}"#;
        assert!(envelope_names_npub(content, "npub1me"));
    }

    #[test]
    fn does_not_match_when_only_other_npubs_are_named() {
        let content = r#"{"kind":"pacto.mentions.envelope.v1","body":"hi","mentions":[{"npub":"npub1other","alias":"other"}]}"#;
        assert!(!envelope_names_npub(content, "npub1me"));
    }

    #[test]
    fn plain_text_never_matches() {
        assert!(!envelope_names_npub("hi team", "npub1me"));
    }

    #[test]
    fn wrong_envelope_kind_never_matches() {
        let content =
            r#"{"kind":"pacto.other.envelope.v1","mentions":[{"npub":"npub1me","alias":"me"}]}"#;
        assert!(!envelope_names_npub(content, "npub1me"));
    }

    #[test]
    fn missing_mentions_key_never_matches_and_does_not_panic() {
        let content = r#"{"kind":"pacto.mentions.envelope.v1","body":"hi"}"#;
        assert!(!envelope_names_npub(content, "npub1me"));
    }

    #[test]
    fn malformed_mentions_value_never_matches_and_does_not_panic() {
        let content = r#"{"kind":"pacto.mentions.envelope.v1","body":"hi","mentions":"invalid"}"#;
        assert!(!envelope_names_npub(content, "npub1me"));
    }

    #[test]
    fn malformed_json_never_matches_and_does_not_panic() {
        assert!(!envelope_names_npub("not { valid json", "npub1me"));
    }
}

#[cfg(test)]
mod get_image_preview_base64_exif_tests {
    use super::get_image_preview_base64;

    /// `image::load_from_memory` / `ImageReader::decode()` never apply EXIF orientation on their
    /// own; `get_image_preview_base64` must read it off the decoder and apply it explicitly, or a
    /// sideways phone photo previews (and then crops) rotated.
    #[test]
    fn applies_exif_orientation_before_resizing() {
        use ::image::{codecs::jpeg::JpegEncoder, ExtendedColorType, ImageEncoder};

        // A narrow portrait raster (2x4): orientation-agnostic decoding would keep it 2x4.
        let (raw_width, raw_height): (u32, u32) = (2, 4);
        let rgb = vec![0u8; (raw_width * raw_height * 3) as usize];

        let mut jpeg_bytes = Vec::new();
        {
            let mut cursor = std::io::Cursor::new(&mut jpeg_bytes);
            let mut encoder = JpegEncoder::new_with_quality(&mut cursor, 90);
            // Minimal little-endian TIFF IFD with a single Orientation=6 (Rotate90 CW) tag.
            let exif_chunk: Vec<u8> = vec![
                0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00,
                0x00, // "II", magic 42, IFD @ offset 8
                0x01, 0x00, // 1 IFD entry
                0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00,
                0x00, // Orientation(0x0112)=SHORT,1,6
                0x00, 0x00, 0x00, 0x00, // next IFD offset = none
            ];
            encoder
                .set_exif_metadata(exif_chunk)
                .expect("jpeg encoder must support embedding exif metadata");
            encoder
                .write_image(&rgb, raw_width, raw_height, ExtendedColorType::Rgb8)
                .expect("failed to encode synthetic test jpeg");
        }

        let path = std::env::temp_dir().join(format!(
            "pacto-exif-orientation-test-{}-{:?}.jpg",
            std::process::id(),
            std::thread::current().id()
        ));
        std::fs::write(&path, &jpeg_bytes).expect("failed to write synthetic test jpeg");

        let result = get_image_preview_base64(path.to_string_lossy().to_string(), 100);
        let _ = std::fs::remove_file(&path);
        let data_uri = result.expect("get_image_preview_base64 should succeed on a valid jpeg");

        let b64_payload = data_uri
            .split(',')
            .nth(1)
            .expect("data URI must carry a base64 payload");
        use base64::Engine;
        let decoded_bytes = base64::engine::general_purpose::STANDARD
            .decode(b64_payload)
            .expect("preview payload must be valid base64");
        let decoded_img = ::image::load_from_memory(&decoded_bytes)
            .expect("preview payload must decode as an image");

        // Rotate90 swaps width and height; failing this means EXIF orientation was ignored.
        assert_eq!(
            decoded_img.width(),
            raw_height,
            "preview width should equal the source height once the 90° EXIF rotation is applied"
        );
        assert_eq!(
            decoded_img.height(),
            raw_width,
            "preview height should equal the source width once the 90° EXIF rotation is applied"
        );
    }
}

#[cfg(test)]
mod preview_fetch_candidate_tests {
    use super::{preview_og_url_fallback, select_preview_fetch_candidates};

    const STORED: &str = "https://example.com/a?id=1&utm_source=n";

    fn only(requested: &str) -> Vec<super::PreviewFetchCandidate> {
        select_preview_fetch_candidates(STORED, Some(&[requested.to_string()]))
    }

    #[test]
    fn drops_foreign_host() {
        assert!(only("https://evil.example/a").is_empty());
    }

    #[test]
    fn drops_changed_port_and_userinfo() {
        assert!(only("https://example.com:444/a?id=1").is_empty());
        assert!(only("https://user@example.com/a?id=1").is_empty());
    }

    #[test]
    fn keeps_a_stripped_url_that_still_contains_a_quote() {
        let stored = "https://example.com/a?id=1'&utm_source=n";
        let fetch = "https://example.com/a?id=1'";
        let got = select_preview_fetch_candidates(stored, Some(&[fetch.to_string()]));
        assert_eq!(got.len(), 1);
        assert_eq!(got[0].fetch_url, fetch);
        assert_eq!(got[0].stored_url, stored);
    }

    #[test]
    fn keeps_stripped_subset_and_equal_unstripped_url() {
        let stripped = only("https://example.com/a?id=1");
        assert_eq!(stripped.len(), 1);
        assert_eq!(stripped[0].fetch_url, "https://example.com/a?id=1");
        assert_eq!(stripped[0].stored_url, STORED);

        let same = only(STORED);
        assert_eq!(same.len(), 1);
        assert_eq!(same[0].fetch_url, STORED);
        assert_eq!(same[0].stored_url, STORED);
    }

    #[test]
    fn drops_added_query_parameters() {
        assert!(only("https://example.com/a?id=1&stolen=1").is_empty());
    }

    #[test]
    fn empty_and_null_lists_yield_no_urls() {
        assert!(select_preview_fetch_candidates(STORED, None).is_empty());
        assert!(select_preview_fetch_candidates(STORED, Some(&[])).is_empty());
    }

    #[test]
    fn og_url_fallback_is_the_stored_url_when_fetch_differs() {
        let fetch_url = "https://example.com/a?id=1";
        assert_eq!(
            preview_og_url_fallback(Some(fetch_url.to_string()), fetch_url, STORED),
            Some(STORED.to_string())
        );
        assert_eq!(
            preview_og_url_fallback(Some(STORED.to_string()), STORED, STORED),
            Some(STORED.to_string())
        );
    }

    #[test]
    fn fetch_drops_fragment_and_secret_query_values() {
        let stored = "see https://cryptpad.fr/pad/#/2/pad/edit/secret and https://example.com/a?token=abc&x=1";
        let raw = select_preview_fetch_candidates(
            stored,
            Some(&[
                "https://cryptpad.fr/pad/#/2/pad/edit/secret".to_string(),
                "https://example.com/a?token=abc&x=1".to_string(),
            ]),
        );
        let fetched: Vec<&str> = raw.iter().map(|c| c.fetch_url.as_str()).collect();
        assert_eq!(
            fetched,
            ["https://cryptpad.fr/pad/", "https://example.com/a?x=1"]
        );
        for c in &raw {
            assert!(!c.stored_url.contains('#') && !c.stored_url.contains("token"));
        }
    }

    #[test]
    fn fetch_accepts_a_caller_that_already_dropped_the_fragment() {
        let stored = "https://cryptpad.fr/pad/#/2/pad/edit/secret";
        let got = select_preview_fetch_candidates(
            stored,
            Some(&["https://cryptpad.fr/pad/".to_string()]),
        );
        assert_eq!(got.len(), 1);
        assert_eq!(got[0].fetch_url, "https://cryptpad.fr/pad/");
        assert_eq!(got[0].stored_url, "https://cryptpad.fr/pad/");
    }

    #[test]
    fn fetch_keeps_trackers_the_caller_kept() {
        let got = only(STORED);
        assert_eq!(got[0].fetch_url, STORED);
    }
}
