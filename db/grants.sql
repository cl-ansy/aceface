-- What the Worker may do. Run as aceface_owner, after schema.sql. The owner
-- needs no grants, since it owns the tables. The Worker gets nothing that isn't
-- here, so a new table needs its line before the Worker can read it.

-- Functions are open to everyone until this is taken back. The first is for those
-- aceface_owner makes later. It can't be limited to a schema, which would leave
-- the built-in default as it is.
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
REVOKE ALL ON FUNCTION
  move_money(),
  lock_wallets(uuid[]),
  save_round(uuid, text, text, jsonb, bigint, timestamptz, text, smallint,
    smallint, jsonb, jsonb, jsonb)
FROM PUBLIC;

-- Accounts. A user is never deleted, since a wallet points at it.
GRANT SELECT, INSERT, UPDATE ON "user" TO aceface_worker;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON "session", "account", "verification" TO aceface_worker;
GRANT SELECT, INSERT, DELETE ON email_sends, password_guesses TO aceface_worker;

-- Money. The columns left out of the insert are the trigger's to fill in.
GRANT SELECT ON wallets, open_sittings, ledger TO aceface_worker;
GRANT INSERT (user_id, table_code, ref, kind, balance_change_cents,
    debt_change_cents, sitting_ref)
  ON ledger TO aceface_worker;
GRANT EXECUTE ON FUNCTION lock_wallets(uuid[]) TO aceface_worker;

-- Live tables. Deleting one takes its visits along without a grant for them.
GRANT SELECT, INSERT, DELETE ON live_tables TO aceface_worker;
GRANT UPDATE (last_visit_at, seats_taken) ON live_tables TO aceface_worker;
GRANT SELECT, INSERT ON table_visits TO aceface_worker;

-- Rounds are added and never changed. save_round runs with the Worker's own
-- rights, so it needs these.
GRANT SELECT, INSERT
  ON tables, rounds, round_players, blackjack_hands, round_details
  TO aceface_worker;
GRANT EXECUTE ON FUNCTION
  save_round(uuid, text, text, jsonb, bigint, timestamptz, text, smallint,
    smallint, jsonb, jsonb, jsonb)
  TO aceface_worker;
