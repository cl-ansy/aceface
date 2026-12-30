-- What the tests share. Only in the test database.

CREATE EXTENSION dblink;
CREATE SCHEMA test;
GRANT USAGE ON SCHEMA test TO aceface_worker;

CREATE FUNCTION test.ok(passed boolean, what text) RETURNS text
LANGUAGE plpgsql AS $$
BEGIN
  IF passed IS NOT TRUE THEN
    RAISE EXCEPTION 'FAILED - %', what;
  END IF;
  RETURN 'ok - ' || what;
END;
$$;

-- Passes only if the statement fails with this SQLSTATE, and from this
-- constraint when one is given.
CREATE FUNCTION test.fails(
  statement text, state text, what text, broken text DEFAULT NULL
) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  got text := 'no error';
  got_constraint text;
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN
    got := SQLSTATE;
    GET STACKED DIAGNOSTICS got_constraint = CONSTRAINT_NAME;
  END;
  IF got <> state THEN
    RAISE EXCEPTION 'FAILED - % (expected %, got %)', what, state, got;
  END IF;
  IF broken <> got_constraint THEN
    RAISE EXCEPTION 'FAILED - % (expected %, got %)', what, broken,
      coalesce(nullif(got_constraint, ''), 'no constraint');
  END IF;
  RETURN 'ok - ' || what;
END;
$$;

-- One ledger row, at the table 'main' for the kinds that need a table.
CREATE FUNCTION test.move(
  player uuid, ref text, kind text, balance_change bigint, debt_change bigint,
  sitting uuid DEFAULT NULL
) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO ledger (user_id, table_code, ref, kind, balance_change_cents,
    debt_change_cents, sitting_ref)
  VALUES (player,
    CASE WHEN kind IN ('buyIn', 'refund', 'earlyCashOut', 'cashOut')
      THEN 'main' ELSE 'wallet' END,
    ref, kind, balance_change, debt_change, sitting);
$$;

-- A player with this much in their wallet.
CREATE FUNCTION test.new_player(cents bigint) RETURNS uuid
LANGUAGE plpgsql AS $$
DECLARE
  player uuid;
BEGIN
  INSERT INTO "user" ("name", "email", "emailVerified")
  VALUES ('Guest 0001', gen_random_uuid() || '@example.com', false)
  RETURNING "id" INTO player;
  PERFORM test.move(player, 'signup', 'grant', cents, 0);
  RETURN player;
END;
$$;

-- A player who has saved their account, so they can host a lobby.
CREATE FUNCTION test.new_host() RETURNS uuid
LANGUAGE plpgsql AS $$
DECLARE
  player uuid := test.new_player(0);
BEGIN
  UPDATE "user" SET "isAnonymous" = false WHERE "id" = player;
  RETURN player;
END;
$$;

-- A blackjack round where one player won 10 credits.
CREATE FUNCTION test.save_round(
  instance uuid, seq bigint, player uuid,
  rules jsonb DEFAULT '{"deckCount": 6, "surrender": "late"}',
  result text DEFAULT 'win'
) RETURNS boolean
LANGUAGE sql AS $$
  SELECT save_round(instance, 'main', 'blackjack', rules, seq, now(),
    '17', 312::smallint, 0::smallint,
    jsonb_build_array(jsonb_build_object('seat', 1, 'userId', player,
      'sittingRef', gen_random_uuid(), 'wageredCents', 1000, 'netCents', 1000)),
    jsonb_build_array(jsonb_build_object('seat', 1, 'hand', 0, 'betCents', 1000,
      'netCents', 1000, 'result', result, 'isDoubled', false,
      'isNatural', false, 'moves', 'HS', 'basicMoves', 'HS')),
    '{"dealer": ["HT", "S7"]}');
$$;


-- For races.sql: connections of their own, and what each is waiting for.

CREATE TABLE test.connections (name text PRIMARY KEY, pid integer NOT NULL);

CREATE FUNCTION test.connect(connection text, role text) RETURNS void
LANGUAGE sql AS $$
  SELECT dblink_connect(connection,
    format('dbname=%s user=%s', current_database(), role));
  INSERT INTO test.connections
  SELECT connection, pid
  FROM dblink(connection, 'SELECT pg_backend_pid()') AS backend (pid integer);
$$;

-- Sends statements without waiting for them.
CREATE FUNCTION test.start(connection text, statements text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF dblink_send_query(connection, statements) <> 1 THEN
    RAISE EXCEPTION 'could not send to %', connection;
  END IF;
END;
$$;

-- Waits for a connection's statements, and gives 'done' or the SQLSTATE they
-- failed with, after ending what's left of a failed transaction. No statement
-- may be a SELECT with no rows, which looks the same as the end of them.
CREATE FUNCTION test.finish(connection text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  outcome text := 'done';
  has_more boolean := true;
BEGIN
  WHILE has_more LOOP
    BEGIN
      PERFORM FROM dblink_get_result(connection) AS result (value text);
      has_more := FOUND;
    EXCEPTION WHEN OTHERS THEN
      outcome := SQLSTATE;
    END;
  END LOOP;
  IF outcome <> 'done' THEN
    PERFORM dblink_exec(connection, 'ROLLBACK');
  END IF;
  RETURN outcome;
END;
$$;

CREATE FUNCTION test.run(connection text, statements text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  outcome text;
BEGIN
  PERFORM test.start(connection, statements);
  outcome := test.finish(connection);
  IF outcome <> 'done' THEN
    RAISE EXCEPTION '% failed with %: %', connection, outcome, statements;
  END IF;
END;
$$;

-- Returns once one connection waits for a lock of the other's, and fails if it
-- never does. This is what forces the order of a race.
CREATE FUNCTION test.wait_until_blocked(waiting text, holding text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  waiting_pid integer := (SELECT pid FROM test.connections WHERE name = waiting);
  holding_pid integer := (SELECT pid FROM test.connections WHERE name = holding);
BEGIN
  FOR attempt IN 1..500 LOOP
    IF holding_pid = ANY (pg_blocking_pids(waiting_pid)) THEN
      RETURN;
    END IF;
    PERFORM pg_sleep(0.01);
  END LOOP;
  RAISE EXCEPTION 'FAILED - % never waited for %', waiting, holding;
END;
$$;

-- Runs the second transaction into the first, which commits only once the
-- second is waiting for it. Gives how the second ended.
CREATE FUNCTION test.race(first text, second text) RETURNS text
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM test.run('a', 'BEGIN; ' || first);
  PERFORM test.start('b', 'BEGIN; ' || second || ' COMMIT;');
  PERFORM test.wait_until_blocked('b', 'a');
  PERFORM test.run('a', 'COMMIT;');
  RETURN test.finish('b');
END;
$$;
