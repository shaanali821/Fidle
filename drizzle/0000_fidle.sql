CREATE TABLE fidle_revision (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL DEFAULT 0,
  write_id TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
INSERT INTO fidle_revision (id) VALUES (1);
--> statement-breakpoint
CREATE TABLE fidle_records (
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (kind,id)
);
