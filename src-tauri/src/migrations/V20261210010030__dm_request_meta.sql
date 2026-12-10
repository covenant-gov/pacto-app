CREATE TABLE dm_request_meta (
    peer_npub TEXT PRIMARY KEY NOT NULL,
    first_seen_at INTEGER NOT NULL,
    tier TEXT NOT NULL CHECK (tier IN ('known', 'unknown', 'spam')),
    verified_username INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE dm_messaged_before (
    peer_npub TEXT PRIMARY KEY NOT NULL,
    at INTEGER NOT NULL
);

ALTER TABLE profiles ADD COLUMN block_reason TEXT
    CHECK (block_reason IS NULL OR block_reason IN ('blocked', 'reported'));

INSERT OR IGNORE INTO settings (key, value) VALUES ('dm_message_policy', 'everyone');

UPDATE profiles SET block_reason = 'blocked' WHERE blocked = 1 AND block_reason IS NULL;

INSERT OR IGNORE INTO dm_request_meta (peer_npub, first_seen_at, tier, verified_username)
SELECT c.chat_identifier,
       COALESCE(
           (SELECT MIN(e.created_at) FROM events e WHERE e.chat_id = c.id AND e.kind IN (14, 15) AND e.mine = 0),
           c.created_at
       ),
       'unknown',
       0
FROM chats c
WHERE c.chat_type = 0
  AND EXISTS (SELECT 1 FROM events e WHERE e.chat_id = c.id AND e.kind IN (14, 15) AND e.mine = 0)
  AND NOT EXISTS (SELECT 1 FROM events e WHERE e.chat_id = c.id AND e.kind IN (14, 15) AND e.mine = 1);

INSERT OR IGNORE INTO dm_messaged_before (peer_npub, at)
SELECT c.chat_identifier,
       COALESCE(
           (SELECT MIN(e.created_at) FROM events e WHERE e.chat_id = c.id AND e.kind IN (14, 15) AND e.mine = 1),
           c.created_at
       )
FROM chats c
WHERE c.chat_type = 0
  AND EXISTS (SELECT 1 FROM events e WHERE e.chat_id = c.id AND e.kind IN (14, 15) AND e.mine = 1);
