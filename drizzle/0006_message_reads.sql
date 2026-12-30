CREATE TABLE IF NOT EXISTS fidle_message_reads (
  user_id TEXT NOT NULL,
  peer_id TEXT NOT NULL,
  last_read_id INTEGER NOT NULL CHECK(last_read_id > 0),
  PRIMARY KEY(user_id,peer_id),
  CHECK(user_id <> peer_id)
);
