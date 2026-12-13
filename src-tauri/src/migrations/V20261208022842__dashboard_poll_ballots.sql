ALTER TABLE dashboard_polls ADD COLUMN vote_method TEXT NOT NULL DEFAULT 'single';
ALTER TABLE dashboard_polls ADD COLUMN rank_limit TEXT;
ALTER TABLE dashboard_polls ADD COLUMN max_selections INTEGER;

ALTER TABLE dashboard_poll_votes ADD COLUMN ballot_json TEXT NOT NULL DEFAULT '[]';
UPDATE dashboard_poll_votes SET ballot_json = json_array(option_id);
ALTER TABLE dashboard_poll_votes DROP COLUMN option_id;
