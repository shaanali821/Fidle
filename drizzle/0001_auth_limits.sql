CREATE TABLE IF NOT EXISTS fidle_auth_limits (
  bucket TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
