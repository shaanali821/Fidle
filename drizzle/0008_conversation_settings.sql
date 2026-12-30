CREATE TABLE IF NOT EXISTS fidle_conversation_settings (
  owner TEXT NOT NULL,
  contact TEXT NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 0,
  favorite INTEGER NOT NULL DEFAULT 0,
  muted INTEGER NOT NULL DEFAULT 0,
  blocked INTEGER NOT NULL DEFAULT 0,
  deleted_through INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(owner,contact),
  CHECK(owner <> contact)
);
