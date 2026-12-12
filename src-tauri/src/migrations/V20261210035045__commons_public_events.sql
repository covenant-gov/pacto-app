CREATE TABLE IF NOT EXISTS commons_public_events (
    event_id TEXT PRIMARY KEY NOT NULL,
    d_tag TEXT NOT NULL,
    author_npub TEXT NOT NULL,
    author_pubkey TEXT NOT NULL,
    kind INTEGER NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    start_unix INTEGER,
    end_unix INTEGER,
    start_date TEXT,
    end_date TEXT,
    start_tzid TEXT NOT NULL DEFAULT 'UTC',
    place TEXT NOT NULL DEFAULT 'online',
    online_link TEXT,
    region_code TEXT,
    tags_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'active',
    expires_at INTEGER NOT NULL,
    squad_id TEXT NOT NULL,
    squad_name TEXT,
    squad_icon_url TEXT,
    mls_group_id TEXT,
    mls_event_id TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    cancelled INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_commons_public_events_d
    ON commons_public_events(author_pubkey, d_tag);
CREATE INDEX IF NOT EXISTS idx_commons_public_events_expires
    ON commons_public_events(expires_at);
CREATE INDEX IF NOT EXISTS idx_commons_public_events_region
    ON commons_public_events(region_code);
CREATE INDEX IF NOT EXISTS idx_commons_public_events_mls
    ON commons_public_events(mls_group_id, mls_event_id);

CREATE TABLE IF NOT EXISTS commons_public_event_rsvps (
    event_id TEXT NOT NULL,
    requester_npub TEXT NOT NULL,
    requester_pubkey TEXT NOT NULL,
    status TEXT NOT NULL,
    approval TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (event_id, requester_npub)
);
CREATE INDEX IF NOT EXISTS idx_commons_public_event_rsvps_event
    ON commons_public_event_rsvps(event_id, approval);
