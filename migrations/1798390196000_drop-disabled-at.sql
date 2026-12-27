-- Up Migration
ALTER TABLE links DROP COLUMN disabled_at;

-- Down Migration
ALTER TABLE links ADD COLUMN disabled_at timestamptz;
