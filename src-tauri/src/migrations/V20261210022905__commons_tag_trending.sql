CREATE TABLE IF NOT EXISTS commons_tag_trending (
    tag TEXT NOT NULL,
    pubkey TEXT NOT NULL,
    last_event_at INTEGER NOT NULL,
    event_count INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (tag, pubkey)
);
CREATE INDEX IF NOT EXISTS idx_commons_tag_trending_last ON commons_tag_trending(last_event_at);
CREATE INDEX IF NOT EXISTS idx_commons_tag_trending_tag ON commons_tag_trending(tag);

CREATE TABLE IF NOT EXISTS commons_nip51_lists (
    kind INTEGER NOT NULL,
    d TEXT NOT NULL DEFAULT '',
    event_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    items_json TEXT NOT NULL,
    title TEXT,
    PRIMARY KEY (kind, d)
);
