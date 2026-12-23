-- Tables players made, by code. The table named main isn't one of them.
CREATE TABLE tables (
  code TEXT NOT NULL PRIMARY KEY,
  creator_id TEXT NOT NULL REFERENCES "user" (id),
  ip TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  -- Null until someone opens it.
  last_visit_at INTEGER
) STRICT, WITHOUT ROWID;

CREATE INDEX tables_creator_idx ON tables (creator_id, created_at);

CREATE INDEX tables_ip_idx ON tables (ip, created_at);

CREATE INDEX tables_unopened_idx ON tables (created_at)
WHERE last_visit_at IS NULL;

CREATE TABLE table_visits (
  user_id TEXT NOT NULL REFERENCES "user" (id),
  code TEXT NOT NULL REFERENCES tables (code) ON DELETE CASCADE,
  PRIMARY KEY (user_id, code)
) STRICT, WITHOUT ROWID;

CREATE INDEX table_visits_code_idx ON table_visits (code);
