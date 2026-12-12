//! Privacy-safe one-line preview stored on a DM chat row.
//! Tokens stay untranslated; the sidebar maps them.

pub const PREVIEW_PHOTO: &str = "photo";
pub const PREVIEW_FILE: &str = "file";
pub const PREVIEW_GIF: &str = "gif";
pub const PREVIEW_WALLET: &str = "wallet";

const PREVIEW_CHARS: usize = 80;
const MENTION_KIND: &str = "pacto.mentions.envelope.v1";

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DmPreviewCandidate {
    pub content: String,
    pub extension: Option<String>,
    pub url: Option<String>,
    pub has_attachment: bool,
    pub at_ms: u64,
    pub mine: bool,
    pub rumor_kind: Option<u16>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DmPreviewRole {
    /// Newest visible message. Bare URLs are removed.
    Last,
    /// Oldest inbound visible message. URLs stay as text.
    RequestFirst,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DmPreviewPick {
    pub preview: String,
    pub at_ms: u64,
    pub from_me: bool,
}

pub fn pick_dm_row_preview(
    candidates: &[DmPreviewCandidate],
    role: DmPreviewRole,
) -> Option<DmPreviewPick> {
    let mut rows: Vec<&DmPreviewCandidate> = candidates.iter().collect();
    match role {
        DmPreviewRole::Last => {
            rows.sort_by(|a, b| b.at_ms.cmp(&a.at_ms).then(b.content.cmp(&a.content)))
        }
        DmPreviewRole::RequestFirst => {
            rows.retain(|row| !row.mine);
            rows.sort_by(|a, b| a.at_ms.cmp(&b.at_ms).then(a.content.cmp(&b.content)));
        }
    }
    for row in rows {
        if let Some(preview) = classify_candidate(row, role) {
            return Some(DmPreviewPick {
                preview,
                at_ms: row.at_ms,
                from_me: row.mine,
            });
        }
    }
    None
}

fn classify_candidate(row: &DmPreviewCandidate, role: DmPreviewRole) -> Option<String> {
    if row.rumor_kind.is_some_and(|kind| kind != 14 && kind != 15) {
        return None;
    }
    if row.has_attachment || row.rumor_kind == Some(15) {
        return Some(attachment_token(
            row.extension.as_deref().unwrap_or(""),
            row.url.as_deref().unwrap_or(""),
            &row.content,
        ));
    }
    classify_text(&row.content, matches!(role, DmPreviewRole::Last))
}

fn attachment_token(extension: &str, url: &str, content: &str) -> String {
    let ext = extension
        .trim()
        .trim_start_matches('.')
        .to_ascii_lowercase();
    let hay = format!("{url} {content}").to_ascii_lowercase();
    if ext == "gif" || hay.contains("image/gif") || is_klipy_url(&hay) {
        return PREVIEW_GIF.to_string();
    }
    if matches!(
        ext.as_str(),
        "jpg" | "jpeg" | "png" | "webp" | "heic" | "heif" | "avif" | "bmp"
    ) {
        return PREVIEW_PHOTO.to_string();
    }
    PREVIEW_FILE.to_string()
}

fn is_klipy_url(lower: &str) -> bool {
    lower.contains("://static.klipy.com")
        || lower.contains("://static1.klipy.com")
        || lower.contains("://static2.klipy.com")
}

fn classify_text(content: &str, strip_urls: bool) -> Option<String> {
    let trimmed = content.trim();
    if trimmed.is_empty() || trimmed == "[Decryption failed]" {
        return None;
    }
    if let Some(value) = json_object(trimmed) {
        if let Some(kind) = value.get("kind").and_then(|v| v.as_str()) {
            if kind == MENTION_KIND {
                let body = value.get("body").and_then(|v| v.as_str()).unwrap_or("");
                if body == trimmed {
                    return None;
                }
                return classify_text(body, strip_urls);
            }
        }
        if let Some(kind) = value.get("type").and_then(|v| v.as_str()) {
            if kind == "wallet_peer_info_remind" || kind == "wallet_tx_request_cancel" {
                return None;
            }
            if kind.starts_with("wallet_") {
                return Some(PREVIEW_WALLET.to_string());
            }
            return None;
        }
        if value.get("schema").and_then(|v| v.as_str()).is_some() {
            return None;
        }
    }
    let text = if strip_urls {
        strip_urls_and_collapse(trimmed)
    } else {
        collapse_ws(trimmed)
    };
    let text = text.trim();
    if text.is_empty() {
        return None;
    }
    Some(truncate_chars(text, PREVIEW_CHARS))
}

fn json_object(content: &str) -> Option<serde_json::Value> {
    if !content.starts_with('{') {
        return None;
    }
    let value: serde_json::Value = serde_json::from_str(content).ok()?;
    value.as_object()?;
    Some(value)
}

fn collapse_ws(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut pending_space = false;
    for ch in input.chars() {
        if ch.is_whitespace() {
            pending_space = !out.is_empty();
            continue;
        }
        if pending_space {
            out.push(' ');
            pending_space = false;
        }
        out.push(ch);
    }
    out
}

fn strip_urls_and_collapse(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    while !rest.is_empty() {
        if let Some(label_end) = markdown_link(rest) {
            let (label, consumed) = label_end;
            push_collapsed(&mut out, label);
            rest = &rest[consumed..];
            continue;
        }
        if let Some(consumed) = bare_url(rest) {
            rest = &rest[consumed..];
            continue;
        }
        let ch = rest.chars().next().unwrap();
        let len = ch.len_utf8();
        push_collapsed(&mut out, &rest[..len]);
        rest = &rest[len..];
    }
    collapse_ws(out.trim())
}

fn push_collapsed(out: &mut String, piece: &str) {
    out.push_str(piece);
}

fn markdown_link(input: &str) -> Option<(&str, usize)> {
    if !input.starts_with('[') {
        return None;
    }
    let close = input.find("](")?;
    let label = &input[1..close];
    let after = &input[close + 2..];
    let end = after.find(')')?;
    let url = &after[..end];
    if !looks_like_url(url) {
        return None;
    }
    Some((label, close + 2 + end + 1))
}

fn bare_url(input: &str) -> Option<usize> {
    let prefix = if input.starts_with("https://") {
        8
    } else if input.starts_with("http://") {
        7
    } else if input.starts_with("www.") {
        4
    } else {
        return None;
    };
    let mut end = prefix;
    for ch in input[prefix..].chars() {
        if ch.is_whitespace() || matches!(ch, '<' | '>' | '"' | '\'') {
            break;
        }
        end += ch.len_utf8();
    }
    if end == prefix {
        return None;
    }
    Some(end)
}

fn looks_like_url(value: &str) -> bool {
    value.starts_with("https://") || value.starts_with("http://") || value.starts_with("www.")
}

fn truncate_chars(input: &str, max_chars: usize) -> String {
    if input.chars().count() <= max_chars {
        return input.to_string();
    }
    input.chars().take(max_chars).collect()
}

pub fn candidate_from_message(message: &crate::Message) -> DmPreviewCandidate {
    let attachment = message.attachments.first();
    DmPreviewCandidate {
        content: message.content.clone(),
        extension: attachment.map(|att| att.extension.clone()),
        url: attachment.map(|att| att.url.clone()),
        has_attachment: attachment.is_some(),
        at_ms: message.at,
        mine: message.mine,
        rumor_kind: message.rumor_kind,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text_row(content: &str, at_ms: u64, mine: bool) -> DmPreviewCandidate {
        DmPreviewCandidate {
            content: content.to_string(),
            extension: None,
            url: None,
            has_attachment: false,
            at_ms,
            mine,
            rumor_kind: Some(14),
        }
    }

    #[test]
    fn plain_text_strips_urls_and_truncates() {
        let long = "a".repeat(90);
        let row = text_row(&format!("see https://example.com/a now\n{long}"), 1, false);
        let pick = pick_dm_row_preview(&[row], DmPreviewRole::Last).unwrap();
        assert!(pick.preview.starts_with("see now "));
        assert_eq!(pick.preview.chars().count(), 80);
        assert!(!pick.preview.contains("example.com"));
        assert!(!pick.preview.contains('\n'));
    }

    #[test]
    fn markdown_link_keeps_the_label() {
        let row = text_row("read [notes](https://example.com/x) please", 1, true);
        let pick = pick_dm_row_preview(&[row], DmPreviewRole::Last).unwrap();
        assert_eq!(pick.preview, "read notes please");
        assert!(pick.from_me);
    }

    #[test]
    fn attachment_tokens() {
        let photo = DmPreviewCandidate {
            content: "https://files.example/a".to_string(),
            extension: Some("png".to_string()),
            url: Some("https://files.example/a".to_string()),
            has_attachment: true,
            at_ms: 2,
            mine: false,
            rumor_kind: Some(15),
        };
        let file = DmPreviewCandidate {
            extension: Some("pdf".to_string()),
            ..photo.clone()
        };
        let gif = DmPreviewCandidate {
            extension: Some("gif".to_string()),
            url: Some("https://static.klipy.com/hd.gif".to_string()),
            content: "https://static.klipy.com/hd.gif".to_string(),
            ..photo.clone()
        };
        assert_eq!(
            pick_dm_row_preview(&[photo], DmPreviewRole::Last)
                .unwrap()
                .preview,
            PREVIEW_PHOTO
        );
        assert_eq!(
            pick_dm_row_preview(&[file], DmPreviewRole::Last)
                .unwrap()
                .preview,
            PREVIEW_FILE
        );
        let gif_pick = pick_dm_row_preview(&[gif], DmPreviewRole::Last).unwrap();
        assert_eq!(gif_pick.preview, PREVIEW_GIF);
        assert!(!gif_pick.preview.contains("klipy"));
    }

    #[test]
    fn wallet_cards_use_the_wallet_token_and_hidden_rows_are_skipped() {
        let wallet = text_row(
            r#"{"version":1,"type":"wallet_tx_request","request_id":"r"}"#,
            3,
            false,
        );
        let grant = text_row(
            r#"{"version":1,"type":"wallet_peer_info_grant","request_id":"r"}"#,
            2,
            false,
        );
        let remind = text_row(
            r#"{"version":1,"type":"wallet_peer_info_remind","request_id":"r"}"#,
            4,
            false,
        );
        let earlier = text_row("hello", 1, false);
        let pick =
            pick_dm_row_preview(&[wallet, grant, remind, earlier], DmPreviewRole::Last).unwrap();
        assert_eq!(pick.preview, PREVIEW_WALLET);
        assert_eq!(pick.at_ms, 3);
    }

    #[test]
    fn delete_of_latest_falls_back_to_previous_message() {
        let older = text_row("earlier note", 1_000, false);
        let newer = text_row("latest note", 2_000, true);
        let both = pick_dm_row_preview(&[older.clone(), newer], DmPreviewRole::Last).unwrap();
        assert_eq!(both.preview, "latest note");
        let after_delete = pick_dm_row_preview(&[older], DmPreviewRole::Last).unwrap();
        assert_eq!(after_delete.preview, "earlier note");
        assert!(!after_delete.from_me);
    }

    #[test]
    fn request_line_keeps_urls_as_text_and_uses_the_oldest_inbound() {
        let first = text_row("see https://example.com/a", 1, false);
        let later = text_row("second", 2, false);
        let mine = text_row("mine", 3, true);
        let pick = pick_dm_row_preview(&[later, mine, first], DmPreviewRole::RequestFirst).unwrap();
        assert_eq!(pick.preview, "see https://example.com/a");
        assert_eq!(pick.at_ms, 1);
    }
}
