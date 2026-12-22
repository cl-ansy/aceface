CREATE TABLE wallets (
  user_id TEXT NOT NULL PRIMARY KEY REFERENCES "user" (id),
  balance_cents INTEGER NOT NULL DEFAULT 0 CHECK (balance_cents >= 0),
  debt_cents INTEGER NOT NULL DEFAULT 0 CHECK (debt_cents >= 0)
) STRICT;

-- A table, not a CHECK on ledger.kind: SQLite can't alter a CHECK without
-- rebuilding the ledger, and a new kind here is one INSERT.
CREATE TABLE ledger_kinds (kind TEXT NOT NULL PRIMARY KEY) STRICT;

INSERT INTO ledger_kinds (kind)
VALUES ('grant'), ('marker'), ('repayment'), ('bankruptcy');

CREATE TABLE ledger (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES wallets (user_id),
  table_id TEXT NOT NULL,
  ref TEXT NOT NULL,
  kind TEXT NOT NULL REFERENCES ledger_kinds (kind),
  balance_change_cents INTEGER NOT NULL,
  debt_change_cents INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (user_id, table_id, ref, kind)
) STRICT;

-- The only thing that changes a wallet, so a wallet is always the sum of its
-- ledger rows, and a row that would take it below zero fails with its CHECK.
CREATE TRIGGER ledger_applies_to_wallet AFTER INSERT ON ledger
BEGIN
  UPDATE wallets
  SET balance_cents = balance_cents + NEW.balance_change_cents,
      debt_cents = debt_cents + NEW.debt_change_cents
  WHERE user_id = NEW.user_id;
  -- INSERT OR IGNORE would skip a failed CHECK above and keep the row.
  SELECT RAISE(ABORT, 'ledger entry not applied') WHERE changes() = 0;
END;
