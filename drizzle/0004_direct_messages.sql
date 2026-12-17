CREATE TABLE IF NOT EXISTS fidle_direct_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  text TEXT NOT NULL,
  sent_at INTEGER NOT NULL,
  client_id TEXT NOT NULL,
  UNIQUE(sender_id,client_id),
  CHECK(sender_id <> recipient_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fidle_direct_outbox ON fidle_direct_messages(sender_id,recipient_id,id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fidle_direct_inbox ON fidle_direct_messages(recipient_id,sender_id,id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fidle_registered_writer ON fidle_records(json_extract(value,'$.userId'))
WHERE kind = 'account' AND id >= 'username:' AND id < 'username;';
