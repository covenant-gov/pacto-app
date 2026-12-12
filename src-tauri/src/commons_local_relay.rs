//! Local-relay acceptance for Commons dual-publish vs NIP-78 30078.

use nostr_relay_builder::prelude::*;
use nostr_sdk::prelude::*;
use std::net::SocketAddr;
use std::time::Duration;

use crate::commons::{
    kind1_event_builder, structured_event_builder, CommonsBroadcastWire, COMMONS_BROADCAST_SCHEMA,
    COMMONS_SLOT_USER,
};
use crate::nostr_tags;
use crate::stored_event::event_kind;

#[derive(Debug)]
struct Nip78QueryPolicy;

impl QueryPolicy for Nip78QueryPolicy {
    fn admit_query<'a>(
        &'a self,
        query: &'a Filter,
        _addr: &'a SocketAddr,
    ) -> BoxedFuture<'a, PolicyResult> {
        Box::pin(async move {
            let hides_30078 = query.kinds.as_ref().is_some_and(|ks| {
                ks.iter().any(|k| k.as_u16() == event_kind::APPLICATION_SPECIFIC)
            });
            if hides_30078 {
                PolicyResult::Reject("nip-78 author-only".into())
            } else {
                PolicyResult::Accept
            }
        })
    }
}

fn sample_wire(expires: i64) -> CommonsBroadcastWire {
    CommonsBroadcastWire {
        schema: COMMONS_BROADCAST_SCHEMA.into(),
        subject: "user".into(),
        message: "hello".into(),
        tags: vec!["neo".into()],
        audience: Some("active_user".into()),
        duration_hours: 24,
        expires_at: expires,
        slot: COMMONS_SLOT_USER.into(),
        squad: None,
        cancelled: None,
        region: None,
    }
}

#[tokio::test]
async fn unauthenticated_reader_sees_kind1_and_30790_not_30078() {
    let builder = RelayBuilder::default().query_policy(Nip78QueryPolicy);
    let relay = LocalRelay::new(builder);
    relay.run().await.expect("local relay starts");
    let url = relay.url().await;

    let author = Keys::generate();
    let created = Timestamp::now();
    let expires = created.as_secs() as i64 + 86400;
    let wire = sample_wire(expires);
    let d = "pacto-commons/user";
    let note = crate::nostr_sign::sign_with(
        kind1_event_builder(&wire, d, author.public_key()).custom_created_at(created),
        &author,
    )
    .unwrap();
    let structured = crate::nostr_sign::sign_with(
        structured_event_builder(&wire, &serde_json::to_string(&wire).unwrap(), d, note.id)
            .custom_created_at(created),
        &author,
    )
    .unwrap();
    let legacy = EventBuilder::new(
        Kind::ApplicationSpecificData,
        r#"{"schema":"pacto.commons.broadcast.v1","subject":"user","message":"old","durationHours":24,"expiresAt":1,"tags":["neo"]}"#,
    )
    .tag(nostr_tags::d_tag([crate::commons::COMMONS_BROADCAST_D_TAG]))
    .custom_created_at(created)
    .sign_with_keys(&author)
    .unwrap();

    let writer = Client::default();
    writer.add_relay(url.clone()).await.unwrap();
    writer.connect().await;
    writer.send_event_to([url.clone()], &note).await.unwrap();
    writer
        .send_event_to([url.clone()], &structured)
        .await
        .unwrap();
    writer.send_event_to([url.clone()], &legacy).await.unwrap();

    let reader = Client::default();
    reader.add_relay(url.clone()).await.unwrap();
    reader.connect().await;
    tokio::time::sleep(Duration::from_millis(150)).await;

    let notes = reader
        .fetch_events_from(
            [url.clone()],
            Filter::new().kind(Kind::TextNote).limit(10),
            Duration::from_secs(3),
        )
        .await
        .unwrap();
    let structured_events = reader
        .fetch_events_from(
            [url.clone()],
            Filter::new().kind(Kind::from_u16(30790)).limit(10),
            Duration::from_secs(3),
        )
        .await
        .unwrap();
    let legacy_events = reader
        .fetch_events_from(
            [url.clone()],
            Filter::new().kind(Kind::ApplicationSpecificData).limit(10),
            Duration::from_secs(3),
        )
        .await
        .unwrap_or_default();

    assert!(
        notes.iter().any(|e| e.id == note.id),
        "kind 1 must be visible without contact"
    );
    assert!(
        structured_events.iter().any(|e| e.id == structured.id),
        "kind 30790 must be visible without contact"
    );
    assert!(
        !legacy_events.iter().any(|e| e.id == legacy.id),
        "kind 30078 must be hidden from an unauthenticated reader"
    );
}
