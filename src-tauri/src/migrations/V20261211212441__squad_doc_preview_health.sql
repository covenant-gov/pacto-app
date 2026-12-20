-- Opt-in preview and on-demand link health for squad docs (stored in the MLS replica).
ALTER TABLE squad_docs ADD COLUMN preview_title TEXT;
ALTER TABLE squad_docs ADD COLUMN favicon_data_url TEXT;
ALTER TABLE squad_docs ADD COLUMN link_status TEXT;
ALTER TABLE squad_docs ADD COLUMN last_checked_at_ms INTEGER;
