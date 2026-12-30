CREATE TABLE IF NOT EXISTS fidle_push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  session_key TEXT NOT NULL,
  subscription TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fidle_push_recipient ON fidle_push_subscriptions(user_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fidle_push_session ON fidle_push_subscriptions(session_key);
