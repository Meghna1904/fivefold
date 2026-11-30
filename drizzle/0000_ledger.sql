CREATE TABLE IF NOT EXISTS ledgers (
  owner TEXT PRIMARY KEY,
  revision INTEGER NOT NULL CHECK (revision > 0),
  payload TEXT NOT NULL CHECK (json_valid(payload))
);
