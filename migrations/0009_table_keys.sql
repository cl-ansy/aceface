-- The key a request to make a table came with, so a repeat finds the table.
-- Null for the ones made before there were keys.
ALTER TABLE tables ADD COLUMN idempotency_key TEXT;

CREATE UNIQUE INDEX tables_idempotency_idx ON tables (creator_id, idempotency_key);
