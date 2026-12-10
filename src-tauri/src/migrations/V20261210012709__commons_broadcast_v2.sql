ALTER TABLE commons_broadcasts ADD COLUMN kind INTEGER NOT NULL DEFAULT 30078;
ALTER TABLE commons_broadcasts ADD COLUMN slot TEXT NOT NULL DEFAULT 'general';
ALTER TABLE commons_broadcasts ADD COLUMN note_event_id TEXT;
ALTER TABLE commons_broadcasts ADD COLUMN source TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE commons_broadcasts ADD COLUMN d_tag TEXT NOT NULL DEFAULT 'pacto_commons_broadcast';

CREATE INDEX IF NOT EXISTS idx_commons_broadcasts_slot
    ON commons_broadcasts(author_npub, slot, created_at);
CREATE INDEX IF NOT EXISTS idx_commons_broadcasts_d_tag
    ON commons_broadcasts(author_npub, d_tag, created_at);

CREATE TABLE IF NOT EXISTS commons_deletions (
    target_event_id TEXT NOT NULL,
    coordinate TEXT NOT NULL DEFAULT '',
    deleter_pubkey TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (target_event_id, deleter_pubkey)
);

CREATE TABLE IF NOT EXISTS commons_squad_profiles (
    squad_id TEXT PRIMARY KEY NOT NULL,
    content_hash TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);
