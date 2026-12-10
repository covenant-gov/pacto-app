ALTER TABLE dm_chat_mutes ADD COLUMN duration TEXT
    CHECK (duration IS NULL OR duration IN ('1h', '8h', '1w', 'forever'));
