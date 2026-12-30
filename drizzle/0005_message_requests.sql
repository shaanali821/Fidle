CREATE TABLE IF NOT EXISTS fidle_message_requests (
  user_low TEXT NOT NULL,
  user_high TEXT NOT NULL,
  requester_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','accepted','declined')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(user_low,user_high),
  CHECK(user_low < user_high),
  CHECK((requester_id = user_low AND recipient_id = user_high) OR (requester_id = user_high AND recipient_id = user_low))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fidle_pending_requests ON fidle_message_requests(recipient_id,status,created_at);
