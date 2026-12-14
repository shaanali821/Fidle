CREATE TABLE IF NOT EXISTS fidle_messages (
  room TEXT NOT NULL,
  position INTEGER NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY(room,position)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fidle_record_expiry ON fidle_records(json_extract(value,'$.expires'))
WHERE kind IN ('invite','session');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fidle_limit_expiry ON fidle_auth_limits(expires_at);
