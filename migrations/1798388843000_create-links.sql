-- Up Migration
CREATE TABLE links (
  code text PRIMARY KEY CHECK (code ~ '^[0-9A-Za-z]{7}$'),
  url text NOT NULL CHECK (char_length(url) <= 2048),
  created_at timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz
);

-- Down Migration
DROP TABLE links;
