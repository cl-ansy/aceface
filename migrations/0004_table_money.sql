INSERT INTO ledger_kinds (kind)
VALUES ('buyIn'), ('refund'), ('earlyCashOut'), ('cashOut');

-- The buy-ins with no cashOut or refund yet, so whether a player has money at a
-- table is one lookup however long their ledger is. Only the triggers write it.
CREATE TABLE open_sittings (
  user_id TEXT NOT NULL REFERENCES wallets (user_id),
  table_id TEXT NOT NULL,
  ref TEXT NOT NULL,
  PRIMARY KEY (user_id, table_id, ref)
) STRICT, WITHOUT ROWID;

CREATE TRIGGER ledger_opens_sitting AFTER INSERT ON ledger
WHEN NEW.kind = 'buyIn'
BEGIN
  INSERT INTO open_sittings (user_id, table_id, ref)
  VALUES (NEW.user_id, NEW.table_id, NEW.ref);
END;

CREATE TRIGGER ledger_ends_sitting AFTER INSERT ON ledger
WHEN NEW.kind IN ('cashOut', 'refund')
BEGIN
  DELETE FROM open_sittings
  WHERE user_id = NEW.user_id AND table_id = NEW.table_id AND ref = NEW.ref;
END;

CREATE TABLE rounds (
  id TEXT NOT NULL PRIMARY KEY,
  table_id TEXT NOT NULL,
  summary TEXT NOT NULL CHECK (json_valid(summary)),
  ended_at INTEGER NOT NULL
) STRICT;

CREATE TABLE round_players (
  round_id TEXT NOT NULL REFERENCES rounds (id),
  seat INTEGER NOT NULL,
  user_id TEXT NOT NULL REFERENCES wallets (user_id),
  net_cents INTEGER NOT NULL,
  PRIMARY KEY (round_id, seat)
) STRICT;
