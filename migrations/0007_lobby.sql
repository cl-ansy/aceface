-- What the lobby says about a table a player made. Every new one is listed. The
-- default keeps out those already made, whose codes were shared as the only way in.
ALTER TABLE tables ADD COLUMN is_listed INTEGER NOT NULL DEFAULT 0;

ALTER TABLE tables ADD COLUMN name TEXT;

-- Written by the table's own object, a moment after someone sits or leaves.
ALTER TABLE tables ADD COLUMN seats_taken INTEGER NOT NULL DEFAULT 0;

CREATE INDEX tables_listed_idx ON tables (seats_taken)
WHERE is_listed = 1;
