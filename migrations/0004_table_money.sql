INSERT INTO ledger_kinds (kind)
VALUES ('buyIn'), ('refund'), ('earlyCashOut'), ('cashOut');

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
