//! Encrypted DM pin prefs — replaceable Kind **30078** (`pacto:dm-pins`), NIP-44 to self.

use futures_util::StreamExt;
use nostr_sdk::prelude::*;
use serde::Serialize;
use std::collections::HashSet;

use crate::get_nostr_client;
use crate::nostr_tags;

pub const DM_PINS_D_TAG: &str = "pacto:dm-pins";
pub const DM_PIN_CAP: usize = 5;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DmPinsSnapshot {
    pub npubs: Vec<String>,
    pub created_at: u64,
}

pub fn normalize_pin_npubs(npubs: Vec<String>) -> Result<Vec<String>, String> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for raw in npubs {
        let npub = raw.trim().to_string();
        if npub.is_empty() {
            continue;
        }
        if seen.insert(npub.clone()) {
            out.push(npub);
        }
        if out.len() > DM_PIN_CAP {
            return Err("at most 5 pins".into());
        }
    }
    Ok(out)
}

fn parse_pin_npubs_lenient(plaintext: &str) -> Option<Vec<String>> {
    let raw: Vec<String> = serde_json::from_str(plaintext).ok()?;
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for raw in raw {
        let npub = raw.trim().to_string();
        if npub.is_empty() {
            continue;
        }
        if seen.insert(npub.clone()) {
            out.push(npub);
        }
        if out.len() == DM_PIN_CAP {
            break;
        }
    }
    Some(out)
}

pub fn pick_newest_event(events: &[Event]) -> Option<&Event> {
    events.iter().max_by_key(|event| event.created_at.as_secs())
}

fn pins_filter(author: PublicKey) -> Filter {
    Filter::new()
        .author(author)
        .kind(Kind::ApplicationSpecificData)
        .custom_tag(
            SingleLetterTag::lowercase(Alphabet::D),
            DM_PINS_D_TAG,
        )
        .limit(20)
}

fn pins_event_builder(ciphertext: &str) -> EventBuilder {
    EventBuilder::new(Kind::ApplicationSpecificData, ciphertext)
        .tag(nostr_tags::d_tag([DM_PINS_D_TAG]))
        .tag(nostr_tags::custom_tag("encrypted", Vec::<String>::new()))
}

#[tauri::command]
pub async fn publish_dm_pins(npubs: Vec<String>) -> Result<u64, String> {
    let npubs = normalize_pin_npubs(npubs)?;
    let plaintext = serde_json::to_string(&npubs).map_err(|e| e.to_string())?;

    let client = get_nostr_client().map_err(|_| "Nostr client not initialized".to_string())?;
    let signer = client.signer().await.map_err(|e| e.to_string())?;
    let pk = signer.get_public_key().await.map_err(|e| e.to_string())?;
    let ciphertext = signer
        .nip44_encrypt(&pk, &plaintext)
        .await
        .map_err(|e| e.to_string())?;

    let builder = pins_event_builder(&ciphertext);
    let event = client
        .sign_event_builder(builder)
        .await
        .map_err(|e| e.to_string())?;
    let created_at = event.created_at.as_secs();

    let send_output = client
        .send_event_to(
            crate::trusted_relays::trusted_relays().iter().cloned(),
            &event,
        )
        .await
        .map_err(|e| e.to_string())?;
    crate::cmds::relays::record_send_outcome(&event, &send_output);

    Ok(created_at)
}

#[tauri::command]
pub async fn fetch_dm_pins() -> Result<Option<DmPinsSnapshot>, String> {
    let client = get_nostr_client().map_err(|_| "Nostr client not initialized".to_string())?;
    let signer = client.signer().await.map_err(|e| e.to_string())?;
    let pk = signer.get_public_key().await.map_err(|e| e.to_string())?;
    let filter = pins_filter(pk);

    let mut stream = client
        .stream_events_from(
            crate::trusted_relays::trusted_relays().to_vec(),
            filter,
            std::time::Duration::from_secs(12),
        )
        .await
        .map_err(|e| e.to_string())?;

    let mut events = Vec::new();
    while let Some(event) = stream.next().await {
        events.push(event);
    }
    events.sort_by_key(|event| std::cmp::Reverse(event.created_at.as_secs()));

    for event in events {
        let Ok(plaintext) = signer.nip44_decrypt(&pk, &event.content).await else {
            continue;
        };
        let Some(npubs) = parse_pin_npubs_lenient(&plaintext) else {
            continue;
        };
        return Ok(Some(DmPinsSnapshot {
            npubs,
            created_at: event.created_at.as_secs(),
        }));
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_rejects_a_sixth_pin() {
        let npubs: Vec<String> = (0..6).map(|i| format!("npub{i}")).collect();
        assert!(normalize_pin_npubs(npubs).is_err());
    }

    #[test]
    fn normalize_dedupes_and_skips_empty() {
        let out = normalize_pin_npubs(vec![
            " alice ".into(),
            "".into(),
            "alice".into(),
            "bob".into(),
        ])
        .unwrap();
        assert_eq!(out, vec!["alice", "bob"]);
    }

    #[test]
    fn pick_newest_uses_created_at() {
        let keys = Keys::generate();
        let older = EventBuilder::new(Kind::ApplicationSpecificData, "old")
            .tag(nostr_tags::d_tag([DM_PINS_D_TAG]))
            .custom_created_at(Timestamp::from_secs(100))
            .sign_with_keys(&keys)
            .unwrap();
        let newer = EventBuilder::new(Kind::ApplicationSpecificData, "new")
            .tag(nostr_tags::d_tag([DM_PINS_D_TAG]))
            .custom_created_at(Timestamp::from_secs(200))
            .sign_with_keys(&keys)
            .unwrap();
        let events = [older, newer];
        let picked = pick_newest_event(&events).unwrap();
        assert_eq!(picked.created_at.as_secs(), 200);
        assert_eq!(picked.content, "new");
    }

    #[tokio::test]
    async fn nip44_ciphertext_hides_plaintext_npubs() {
        let keys = Keys::generate();
        let pk = keys.public_key();
        let peer = Keys::generate().public_key().to_bech32().unwrap();
        let plaintext = serde_json::to_string(&vec![peer.clone()]).unwrap();
        let ciphertext = keys.nip44_encrypt(&pk, &plaintext).await.unwrap();
        assert!(!ciphertext.contains(&peer), "ciphertext leaked npub");
        assert_ne!(ciphertext, plaintext);

        let event = pins_event_builder(&ciphertext)
            .sign_with_keys(&keys)
            .unwrap();
        assert!(!event.content.contains(&peer));
        assert!(!event.as_json().contains(&peer));

        let decrypted = keys.nip44_decrypt(&pk, &event.content).await.unwrap();
        assert_eq!(decrypted, plaintext);
        let npubs: Vec<String> = serde_json::from_str(&decrypted).unwrap();
        assert_eq!(npubs, vec![peer]);
    }
}
