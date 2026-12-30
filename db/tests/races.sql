-- Run as postgres, which only directs. Each transaction is on a connection of
-- the Worker's own, and test.race commits the first once the second waits for it.
-- A race that needs a lock is run again without it, and has to go wrong or fail.

SET statement_timeout = '30s';
SELECT test.connect('a', 'aceface_worker') \g /dev/null
SELECT test.connect('b', 'aceface_worker') \g /dev/null
SELECT test.connect('c', 'aceface_worker') \g /dev/null
SELECT test.connect('admin', 'postgres') \g /dev/null

CREATE FUNCTION test.lock(player uuid) RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT lock_wallets(ARRAY[%L]::uuid[]); ', player);
$$;

-- The movements, as the Worker calls them. dblink reads one column.
CREATE FUNCTION test.buy_in(player uuid, table_session text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('SELECT buy_in(%L, ''main'', %L); ', player,
    test.session(player, table_session));
$$;

CREATE FUNCTION test.refund(player uuid, table_session text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('SELECT refund(%L, ''main'', %L, 100000); ', player,
    test.session(player, table_session));
$$;

CREATE FUNCTION test.marker(player uuid, key text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('SELECT applied FROM take_marker(%L, %L, ''2026-12-26'', 100,
    100000); ', player, key);
$$;

CREATE FUNCTION test.repayment(player uuid, key text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('SELECT applied FROM repay_debt(%L, %L, 60000, ''2026-12-26''); ',
    player, key);
$$;

CREATE FUNCTION test.bankruptcy(player uuid, utc_day text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('SELECT applied FROM declare_bankruptcy(%L, %L, 100, 100000); ',
    player, utc_day);
$$;

CREATE FUNCTION test.early_cash_out(player uuid, table_session text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('SELECT record_entries(%L, 100000); ',
    jsonb_build_array(jsonb_build_object('kind', 'earlyCashOut', 'userId', player,
      'tableCode', 'main', 'ref', test.session(player, table_session),
      'balanceChangeCents', 60000,
      'debtChangeCents', 0)));
$$;

-- The same checks and inserts without the lock, which the functions always take.
CREATE FUNCTION test.unlocked_buy_in(player uuid, table_session text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('INSERT INTO ledger (user_id, table_code, ref, kind,
      balance_change_cents, debt_change_cents)
    SELECT user_id, ''main'', %2$L, ''buyIn'', -balance_cents, 0 FROM wallets
    WHERE user_id = %1$L
      AND NOT EXISTS (SELECT FROM table_sessions
        WHERE table_sessions.user_id = wallets.user_id AND closed_at IS NULL)
      AND NOT EXISTS (SELECT FROM ledger WHERE ledger.user_id = wallets.user_id
        AND table_code = ''main'' AND ref = %2$L AND kind = ''refund''); ',
    player, test.session(player, table_session));
$$;

CREATE FUNCTION test.unlocked_refund(player uuid, table_session text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('INSERT INTO ledger (user_id, table_code, ref, kind,
      balance_change_cents, debt_change_cents)
    SELECT %1$L, ''main'', %2$L, ''refund'', coalesce((
      SELECT -balance_change_cents FROM ledger WHERE user_id = %1$L
        AND table_code = ''main'' AND ref = %2$L AND kind = ''buyIn''), 0), 0; ',
    player, test.session(player, table_session));
$$;

CREATE FUNCTION test.unlocked_marker(player uuid, key text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('INSERT INTO ledger (user_id, table_code, ref, kind,
      balance_change_cents, debt_change_cents)
    SELECT user_id, ''wallet'', %2$L, ''marker'', 100000, 100000 FROM wallets
    WHERE user_id = %1$L AND balance_cents < 100
      AND NOT EXISTS (SELECT FROM table_sessions
        WHERE table_sessions.user_id = wallets.user_id AND closed_at IS NULL); ',
    player, key);
$$;

CREATE FUNCTION test.unlocked_repayment(player uuid, key text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('INSERT INTO ledger (user_id, table_code, ref, kind,
      balance_change_cents, debt_change_cents)
    SELECT user_id, ''wallet'', %2$L, ''repayment'', -60000, -60000 FROM wallets
    WHERE user_id = %1$L AND balance_cents >= 60000 AND debt_cents >= 60000; ',
    player, key);
$$;

CREATE FUNCTION test.unlocked_bankruptcy(player uuid, utc_day text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('INSERT INTO ledger (user_id, table_code, ref, kind,
      balance_change_cents, debt_change_cents)
    SELECT user_id, ''wallet'', %2$L, ''bankruptcy'', 100000, -debt_cents
    FROM wallets
    WHERE user_id = %1$L AND debt_cents > 0 AND balance_cents < 100
      AND NOT EXISTS (SELECT FROM table_sessions
        WHERE table_sessions.user_id = wallets.user_id AND closed_at IS NULL); ',
    player, utc_day);
$$;

CREATE FUNCTION test.unlocked_early_cash_out(player uuid, table_session text)
RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT test.move(%L, %L, ''earlyCashOut'', 60000, 0); ',
    player, table_session);
$$;

-- TWO BUY-INS

SELECT test.new_player(100000) AS player \gset
SELECT test.race(test.buy_in(:'player', 'one'),
  test.buy_in(:'player', 'two')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1 AND min(ref) = test.session(:'player', 'one')
    AND min(balance_change_cents) = -100000,
  'of two buy-ins the first takes the money, and the second takes nothing')
FROM ledger WHERE user_id = :'player' AND kind = 'buyIn';

SELECT test.new_player(100000) AS player \gset
SELECT test.race(test.unlocked_buy_in(:'player', 'one'),
  test.unlocked_buy_in(:'player', 'two')) AS outcome \gset
SELECT test.ok(:'outcome' = '23514',
  '  without the lock, the second passes its check and fails as an overdraft');

SELECT test.new_player(100000) AS player \gset
SELECT test.race(test.buy_in(:'player', 'one'),
  test.buy_in(:'player', 'one')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1,
  'one buy-in sent twice at once is taken once')
FROM ledger WHERE user_id = :'player' AND kind = 'buyIn';

-- TWO MARKERS

SELECT test.new_player(0) AS player \gset
SELECT test.race(test.marker(:'player', 'one'),
  test.marker(:'player', 'two')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND debt_cents = 100000,
  'of two markers only the first is lent')
FROM wallets WHERE user_id = :'player';

SELECT test.new_player(0) AS player \gset
SELECT test.race(test.unlocked_marker(:'player', 'one'),
  test.unlocked_marker(:'player', 'two')) AS outcome \gset
SELECT test.ok(debt_cents = 200000, '  without the lock, both are lent')
FROM wallets WHERE user_id = :'player';

-- TWO REPAYMENTS

SELECT test.new_player(0) AS player \gset
SELECT test.move(:'player', 'debt', 'marker', 100000, 100000) \g /dev/null
SELECT test.race(test.repayment(:'player', 'one'), test.repayment(:'player', 'two'))
  AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND balance_cents = 40000 AND debt_cents = 40000,
  'of two repayments that can''t both be paid, only the first is')
FROM wallets WHERE user_id = :'player';

SELECT test.new_player(0) AS player \gset
SELECT test.move(:'player', 'debt', 'marker', 100000, 100000) \g /dev/null
SELECT test.race(test.unlocked_repayment(:'player', 'one'),
  test.unlocked_repayment(:'player', 'two')) AS outcome \gset
SELECT test.ok(:'outcome' = '23514',
  '  without the lock, the second passes its check and fails as an overdraft');

-- TWO BANKRUPTCIES
-- On either side of midnight, since the trigger drops a second one with the same
-- day whether or not there's a lock.

SELECT test.new_player(0) AS player \gset
SELECT test.move(:'player', 'debt', 'marker', 100000, 100000) \g /dev/null
SELECT test.move(:'player', 'one', 'buyIn', -100000, 0) \g /dev/null
SELECT test.move(:'player', 'one', 'cashOut', 0, 0) \g /dev/null
SELECT test.race(test.bankruptcy(:'player', '2026-12-26'),
  test.bankruptcy(:'player', '2026-12-27')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND balance_cents = 100000 AND debt_cents = 0,
  'of two bankruptcies only the first gives the grant')
FROM wallets WHERE user_id = :'player';

SELECT test.new_player(0) AS player \gset
SELECT test.move(:'player', 'debt', 'marker', 100000, 100000) \g /dev/null
SELECT test.move(:'player', 'one', 'buyIn', -100000, 0) \g /dev/null
SELECT test.move(:'player', 'one', 'cashOut', 0, 0) \g /dev/null
SELECT test.race(test.unlocked_bankruptcy(:'player', '2026-12-26'),
  test.unlocked_bankruptcy(:'player', '2026-12-27')) AS outcome \gset
SELECT test.ok(:'outcome' = '23514',
  '  without the lock, the second passes its check and clears a debt that''s gone');

-- A REPAYMENT AND A SAVE

CREATE FUNCTION test.save(player uuid, account uuid) RETURNS text
LANGUAGE sql AS $$
  SELECT format('SELECT saved_grants(%L, %L, 100000); ', player, account);
$$;

CREATE FUNCTION test.unlocked_save(player uuid) RETURNS text
LANGUAGE sql AS $$
  SELECT format('INSERT INTO ledger (user_id, table_code, ref, kind,
      balance_change_cents, debt_change_cents)
    SELECT user_id, ''wallet'', ''save-debt'', ''grant'', 0, -debt_cents
    FROM wallets WHERE user_id = %L; ', player);
$$;

SELECT test.new_player(0) AS player \gset
SELECT test.move(:'player', 'debt', 'marker', 100000, 100000) \g /dev/null
INSERT INTO "account" ("accountId", "providerId", "userId", "updatedAt")
VALUES (:'player', 'credential', :'player', now())
RETURNING "id" AS account \gset
SELECT test.race(test.repayment(:'player', 'one'), test.save(:'player', :'account'))
  AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND balance_cents = 100000 AND debt_cents = 0,
  'a save that arrives during a repayment clears what''s left of the debt')
FROM wallets WHERE user_id = :'player';

SELECT test.new_player(0) AS player \gset
SELECT test.move(:'player', 'debt', 'marker', 100000, 100000) \g /dev/null
SELECT test.race(test.unlocked_repayment(:'player', 'one'),
  test.unlocked_save(:'player')) AS outcome \gset
SELECT test.ok(:'outcome' = '23514',
  '  without the lock, it clears the whole debt and fails');

-- A BUY-IN AND ITS REFUND

SELECT test.new_player(100000) AS player \gset
SELECT test.race(test.refund(:'player', 'one'),
  test.buy_in(:'player', 'one')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND balance_cents = 100000,
  'a buy-in that arrives during its refund takes nothing')
FROM wallets WHERE user_id = :'player';

SELECT test.new_player(100000) AS player \gset
SELECT test.race(test.unlocked_refund(:'player', 'one'),
  test.unlocked_buy_in(:'player', 'one')) AS outcome \gset
SELECT test.ok(:'outcome' = '23514' AND balance_cents = 100000,
  '  without the lock, it fails and leaves the wallet whole')
FROM wallets WHERE user_id = :'player';

SELECT test.new_player(100000) AS player \gset
SELECT test.race(test.buy_in(:'player', 'one'),
  test.refund(:'player', 'one')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND balance_cents = 100000,
  'a refund that arrives during its buy-in gives the money back')
FROM wallets WHERE user_id = :'player';

SELECT test.new_player(100000) AS player \gset
SELECT test.race(test.unlocked_buy_in(:'player', 'one'),
  test.unlocked_refund(:'player', 'one')) AS outcome \gset
SELECT test.ok(:'outcome' = '23514' AND balance_cents = 0,
  '  without the lock, it finds no buy-in, and fails')
FROM wallets WHERE user_id = :'player';
SELECT test.ok(count(*) = 1, '  which leaves the table session open')
FROM table_sessions WHERE user_id = :'player' AND closed_at IS NULL;
SELECT test.run('b', test.unlocked_refund(:'player', 'one')) \g /dev/null
SELECT test.ok(balance_cents = 100000, '  and trying again gives the money back')
FROM wallets WHERE user_id = :'player';

-- AN EARLY CASH-OUT AND A REFUND

SELECT test.new_player(100000) AS player \gset
SELECT test.move(:'player', 'one', 'buyIn', -100000, 0) \g /dev/null
SELECT test.race(test.early_cash_out(:'player', 'one'),
  test.refund(:'player', 'one')) AS outcome \gset
SELECT test.ok(:'outcome' = '23514' AND balance_cents = 60000,
  'a refund that arrives during an early cash-out fails')
FROM wallets WHERE user_id = :'player';

SELECT test.new_player(100000) AS player \gset
SELECT test.move(:'player', 'one', 'buyIn', -100000, 0) \g /dev/null
SELECT test.race(test.unlocked_early_cash_out(:'player', 'one'),
  test.unlocked_refund(:'player', 'one')) AS outcome \gset
SELECT test.ok(:'outcome' = '23514' AND balance_cents = 60000,
  '  and without the lock too')
FROM wallets WHERE user_id = :'player';

SELECT test.new_player(100000) AS player \gset
SELECT test.move(:'player', 'one', 'buyIn', -100000, 0) \g /dev/null
SELECT test.race(test.refund(:'player', 'one'),
  test.early_cash_out(:'player', 'one')) AS outcome \gset
SELECT test.ok(:'outcome' = '23514' AND balance_cents = 100000,
  'an early cash-out that arrives during a refund fails')
FROM wallets WHERE user_id = :'player';

-- THE ORDER OF A PLAYER'S ROWS
-- b's insert draws its id first and waits. a's then goes in ahead of it. Neither
-- the ids nor the totals may say otherwise, though b never called lock_wallets.

SELECT test.new_player(0) AS player \gset
SELECT test.run('a', 'BEGIN; ' || test.lock(:'player')) \g /dev/null
SELECT test.start('b',
  format('SELECT test.move(%L, ''b'', ''grant'', 20, 0)', :'player')) \g /dev/null
SELECT test.wait_until_blocked('b', 'a') \g /dev/null
SELECT test.run('a',
  format('SELECT test.move(%L, ''a'', ''grant'', 1, 0); COMMIT;', :'player')) \g /dev/null
SELECT test.finish('b') AS outcome \gset
SELECT test.ok(:'outcome' = 'done'
    AND array_agg(balance_after_cents ORDER BY id) = ARRAY[0, 1, 21]::bigint[]
    AND array_agg(ref ORDER BY created_at) = ARRAY['signup', 'a', 'b'],
  'the trigger alone keeps ids, times and totals in the order they applied')
FROM ledger WHERE user_id = :'player';

-- LOCKING SEVERAL WALLETS
-- c holds one of two wallets while a and b each ask for both, in opposite
-- orders. Then c lets go.

CREATE FUNCTION test.lock_wallets_as_given(user_ids uuid[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  player uuid;
BEGIN
  FOREACH player IN ARRAY user_ids LOOP
    PERFORM FROM wallets WHERE user_id = player FOR NO KEY UPDATE;
  END LOOP;
END;
$$;

-- The statement is a format that takes the two players.
CREATE FUNCTION test.both_ways(statement text, low uuid, high uuid)
RETURNS text[] LANGUAGE plpgsql AS $$
DECLARE
  for_both text := 'BEGIN; ' || statement || ' COMMIT;';
BEGIN
  PERFORM test.run('c', 'BEGIN; ' || test.lock(low));
  PERFORM test.start('a', format(for_both, low, high));
  PERFORM test.wait_until_blocked('a', 'c');
  PERFORM test.start('b', format(for_both, high, low));
  PERFORM test.wait_until_blocked('b', 'a');
  PERFORM test.run('c', 'COMMIT;');
  RETURN ARRAY[test.finish('a'), test.finish('b')];
END;
$$;

SELECT test.new_player(0) AS low \gset
SELECT test.new_player(0) AS high \gset
SELECT test.ok(
  test.both_ways('SELECT lock_wallets(ARRAY[%L, %L]::uuid[]);', :'low', :'high')
    = ARRAY['done', 'done'],
  'lock_wallets on the same players in opposite orders doesn''t deadlock');
SELECT test.ok(
  '40P01' = ANY (test.both_ways(
    'SELECT test.lock_wallets_as_given(ARRAY[%L, %L]::uuid[]);', :'low', :'high')),
  '  locking them in the order given does');

SELECT test.move(:'low', 'one', 'buyIn', 0, 0),
  test.move(:'high', 'one', 'buyIn', 0, 0) \g /dev/null
SELECT test.ok(
  test.both_ways($entries$SELECT record_entries(jsonb_build_array(
      jsonb_build_object('kind', 'cashOut', 'userId', %1$L, 'tableCode', 'main',
        'ref', test.session(%1$L, 'one'), 'balanceChangeCents', 500,
        'debtChangeCents', 0),
      jsonb_build_object('kind', 'cashOut', 'userId', %2$L, 'tableCode', 'main',
        'ref', test.session(%2$L, 'one'), 'balanceChangeCents', 500,
        'debtChangeCents', 0)), 100000);$entries$,
    :'low', :'high') = ARRAY['done', 'done'],
  'two tables'' entries for the same players in opposite orders don''t deadlock');
SELECT test.ok(sum(balance_cents) = 1000, '  and each is paid once')
FROM wallets WHERE user_id IN (:'low', :'high');
SELECT test.ok(
  '40P01' = ANY (test.both_ways($$SELECT test.move(%L, 'x', 'grant', 1, 0);
    SELECT test.move(%L, 'x', 'grant', 1, 0);$$, :'low', :'high')),
  '  without locking them all first, they do');

-- SAVING ROUNDS

SELECT test.new_player(0) AS player \gset
SELECT test.move(:'player', 'round', 'buyIn', 0, 0) \g /dev/null
SELECT uuidv7() AS instance \gset
SELECT test.race(test.lock(:'player'), format(
  'SELECT test.save_round(%L, 10, %L); ', :'instance', :'player')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done', 'a round waits while its player''s wallet is locked');

-- A ROUND AND A CASH-OUT

-- save_round without its lock, as it was in 0009.
SELECT replace(replace(pg_get_functiondef(oid),
    'FUNCTION public.', 'FUNCTION test.unlocked_'),
    'PERFORM public.lock_wallets(', 'PERFORM cardinality(')
FROM pg_proc
WHERE proname = 'save_round' AND pronamespace = 'public'::regnamespace \gexec

-- Each of these players wins 1000 in the table session 'one', in seats 1 and up.
CREATE FUNCTION test.winning_round(prefix text, VARIADIC players uuid[])
RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT %ssave_round(uuidv7(), ''main'', ''roulette'', ''{}'', 1,
      now(), ''17'', NULL, NULL, %L, ''[]'', ''{}''); ', prefix,
    jsonb_agg(jsonb_build_object('seat', seat, 'userId', player,
      'tableSessionId', test.session(player, 'one'), 'wageredCents', 1000,
      'netCents', 1000)))
  FROM unnest(players) WITH ORDINALITY AS seats (player, seat);
$$;

-- And leaves with 2000.
CREATE FUNCTION test.cash_outs(VARIADIC players uuid[]) RETURNS text
LANGUAGE sql AS $$
  SELECT format('SELECT record_entries(%L, 100000); ',
    jsonb_agg(jsonb_build_object('kind', 'cashOut', 'userId', player,
      'tableCode', 'main', 'ref', test.session(player, 'one'),
      'balanceChangeCents', 2000, 'debtChangeCents', 0)))
  FROM unnest(players) AS player;
$$;

SELECT test.new_player(1000) AS winner \gset
SELECT test.move(:'winner', 'one', 'buyIn', -1000, 0) \g /dev/null
SELECT test.race(test.cash_outs(:'winner'),
  test.winning_round('test.unlocked_', :'winner')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND net_worth_cents = 2000
    AND peak_net_worth_cents = 2000,
  'a round that arrives during a cash-out counts once, with only the trigger''s lock')
FROM player_stats WHERE user_id = :'winner';

-- c holds the first wallet while a waits for it to pay both players out. b's round
-- has them in the other order. Then c lets go.
CREATE FUNCTION test.round_into_cash_out(prefix text, low uuid, high uuid)
RETURNS text[] LANGUAGE plpgsql AS $$
BEGIN
  PERFORM test.run('c', 'BEGIN; ' || test.lock(low));
  PERFORM test.start('a', test.cash_outs(low, high));
  PERFORM test.wait_until_blocked('a', 'c');
  PERFORM test.start('b', test.winning_round(prefix, high, low));
  PERFORM test.wait_until_blocked('b', 'a');
  PERFORM test.run('c', 'COMMIT;');
  RETURN ARRAY[test.finish('a'), test.finish('b')];
END;
$$;

SELECT test.new_player(1000) AS low \gset
SELECT test.new_player(1000) AS high \gset
SELECT test.move(:'low', 'one', 'buyIn', -1000, 0),
  test.move(:'high', 'one', 'buyIn', -1000, 0) \g /dev/null
SELECT test.ok(
  test.round_into_cash_out('public.', :'low', :'high') = ARRAY['done', 'done'],
  'a round that arrives during its players'' cash-outs doesn''t deadlock');
SELECT test.ok(count(*) = 2 AND bool_and(net_worth_cents = 2000
    AND peak_net_worth_cents = 2000 AND rounds = 1),
  '  and counts once for each')
FROM player_stats JOIN game_stats USING (user_id)
WHERE user_id IN (:'low', :'high');

SELECT test.new_player(1000) AS low \gset
SELECT test.new_player(1000) AS high \gset
SELECT test.move(:'low', 'one', 'buyIn', -1000, 0),
  test.move(:'high', 'one', 'buyIn', -1000, 0) \g /dev/null
SELECT test.ok(
  '40P01' = ANY (
    test.round_into_cash_out('test.unlocked_', :'low', :'high')),
  '  without locking all their wallets first, it does');

-- ROUNDS SENT AT ONCE

SELECT uuidv7() AS instance \gset
SELECT format('SELECT test.save_round(%L, 10, %L, ''{"deckCount": 2}''); ',
  :'instance', :'player') AS save \gset
SELECT test.race(:'save', :'save') AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1,
  'one round sent twice at once is stored once')
FROM round_players
JOIN rounds ON rounds.id = round_id
JOIN tables ON tables.id = table_id
WHERE instance_id = :'instance';

SELECT uuidv7() AS instance \gset
SELECT test.race(
  format('SELECT test.save_round(%L, 10, %L); ', :'instance', :'player'),
  format('SELECT test.save_round(%L, 20, %L); ', :'instance', :'player')
) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 2
    AND count(DISTINCT tables.id) = 1,
  'a new table''s first two rounds, sent at once, are both stored at one table')
FROM rounds
JOIN tables ON tables.id = table_id
WHERE instance_id = :'instance';

-- ACCOUNTS

-- Runs the second transaction whole before the first commits, for one that has
-- no lock to wait for.
CREATE FUNCTION test.overlap(first text, second text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM test.run('a', 'BEGIN; ' || first);
  PERFORM test.run('b', 'BEGIN; ' || second || ' COMMIT;');
  PERFORM test.run('a', 'COMMIT;');
END;
$$;

-- A guest with a link to save their account, or a saved player whose password is
-- 'old' with a link to reset it. The player's id is the link's token.
CREATE FUNCTION test.linked_player(purpose text) RETURNS uuid
LANGUAGE plpgsql AS $$
DECLARE
  player uuid := test.new_player(0);
BEGIN
  UPDATE "user" SET "isAnonymous" = (purpose = 'save') WHERE "id" = player;
  IF purpose = 'reset' THEN
    INSERT INTO "account" ("accountId", "providerId", "userId", "password", "updatedAt")
    VALUES (player, 'credential', player, 'old', now());
  END IF;
  INSERT INTO "verification" ("identifier", "value", "expiresAt")
  VALUES (player, 'link-' || player, now() + interval '1 hour');
  RETURN player;
END;
$$;

CREATE FUNCTION test.finish_link(purpose text, player uuid, hash text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('SELECT finish_link(%L, %L, %L, %L, %L, ''kept'', now(), 100000); ',
    purpose, player, player || '@example.com', player, hash);
$$;

CREATE FUNCTION test.replace_password(player uuid) RETURNS text
LANGUAGE sql AS $$
  SELECT format('SELECT replace_password(%L, ''old'', ''new'', ''kept'', ''none'',
    now()); ', player);
$$;

CREATE FUNCTION test.new_session(player uuid) RETURNS text
LANGUAGE sql AS $$
  SELECT format('INSERT INTO "session" ("token", "userId", "expiresAt", "updatedAt")
    VALUES (%1$L, %1$L, now() + interval ''1 day'', now()); ', player);
$$;

CREATE FUNCTION test.keep_session(player uuid) RETURNS text
LANGUAGE sql AS $$
  SELECT format('SELECT keep_session(%L, ''old''); ', player);
$$;

-- Only the statements that decide the race.
CREATE FUNCTION test.unlocked_finish_link(purpose text, player uuid, hash text)
RETURNS text LANGUAGE sql AS $$
  SELECT format('INSERT INTO "account"
      ("accountId", "providerId", "userId", "password", "updatedAt")
    SELECT "id", ''credential'', "id", %3$L, now() FROM "user"
    WHERE "id" = %2$L AND "isAnonymous" = (%1$L = ''save'')
      AND EXISTS (SELECT FROM "verification" WHERE "identifier" = %2$L);
    UPDATE "user" SET "isAnonymous" = false WHERE "id" = %2$L;
    DELETE FROM "verification" WHERE "identifier" = %2$L; ',
    purpose, player, hash);
$$;

CREATE FUNCTION test.unlocked_keep_session(player uuid) RETURNS text
LANGUAGE sql AS $$
  SELECT format('DELETE FROM "session" WHERE "token" = %L
    AND NOT EXISTS (SELECT FROM "account"
      WHERE "account"."userId" = "session"."userId" AND "password" = ''old''); ',
    player);
$$;

-- TWO USES OF ONE LINK

SELECT test.linked_player('save') AS player \gset
SELECT test.race(test.finish_link('save', :'player', 'one'),
  test.finish_link('save', :'player', 'two')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1 AND min("password") = 'one',
  'of two uses of a link that saves a guest, only the first sets a password')
FROM "account" WHERE "userId" = :'player';

SELECT test.linked_player('save') AS player \gset
SELECT test.race(test.unlocked_finish_link('save', :'player', 'one'),
  test.unlocked_finish_link('save', :'player', 'two')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 2, '  without the lock, both do')
FROM "account" WHERE "userId" = :'player';

SELECT test.linked_player('reset') AS player \gset
SELECT test.race(test.finish_link('reset', :'player', 'one'),
  test.finish_link('reset', :'player', 'two')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1 AND min("password") = 'one',
  'of two uses of a link that resets a password, only the first sets one')
FROM "account" WHERE "userId" = :'player';

SELECT test.linked_player('reset') AS player \gset
SELECT test.race(test.unlocked_finish_link('reset', :'player', 'one'),
  test.unlocked_finish_link('reset', :'player', 'two')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 2, '  without the lock, both do')
FROM "account" WHERE "userId" = :'player' AND "password" <> 'old';

-- A SIGN-IN AND A NEW PASSWORD
-- In the first two the session is added after the change has deleted the others,
-- so only keep_session can end it.

SELECT test.linked_player('reset') AS player \gset
SELECT test.race(test.replace_password(:'player'),
  test.new_session(:'player') || test.keep_session(:'player')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 0,
  'a session made with the old password during a change is ended')
FROM "session" WHERE "userId" = :'player';

SELECT test.linked_player('reset') AS player \gset
SELECT test.overlap(test.replace_password(:'player'),
  test.new_session(:'player') || test.unlocked_keep_session(:'player')) \g /dev/null
SELECT test.ok(count(*) = 1, '  without the lock, it''s kept')
FROM "session" WHERE "userId" = :'player';

SELECT test.linked_player('reset') AS player \gset
SELECT test.run('a', test.new_session(:'player')) \g /dev/null
SELECT test.race(test.keep_session(:'player'), test.replace_password(:'player'))
  AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1 AND count("session"."id") = 0,
  'a change that arrives while a session is being kept ends it')
FROM "account" LEFT JOIN "session" USING ("userId")
WHERE "userId" = :'player' AND "password" = 'new';

SELECT test.linked_player('save') AS player \gset
SELECT test.run('a', 'BEGIN; ' || test.new_session(:'player')) \g /dev/null
SELECT test.start('b', test.finish_link('save', :'player', 'new')) \g /dev/null
SELECT test.wait_until_blocked('b', 'a') \g /dev/null
SELECT test.start('a', test.keep_session(:'player') || 'COMMIT;') \g /dev/null
SELECT test.finish('a') AS sign_in, test.finish('b') AS link \gset
SELECT test.ok(:'sign_in' = 'done' AND :'link' = 'done',
  'a link and a session added in one transaction with its check don''t deadlock');

-- A SAVE AND A CASH-OUT
-- a has the wallet when b asks for it, and then changes it twice, which takes a
-- lock on the user's row too.

CREATE FUNCTION test.cash_out_into(player uuid, save text) RETURNS text[]
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM test.run('a', 'BEGIN; ' || test.lock(player));
  PERFORM test.start('b', 'BEGIN; ' || save || ' COMMIT;');
  PERFORM test.wait_until_blocked('b', 'a');
  PERFORM test.start('a', test.early_cash_out(player, 'one')
    || format('SELECT test.move(%L, ''one'', ''cashOut'', 500, 0); COMMIT;', player));
  RETURN ARRAY[test.finish('a'), test.finish('b')];
END;
$$;

SELECT test.linked_player('save') AS player \gset
SELECT test.move(:'player', 'one', 'buyIn', 0, 0) \g /dev/null
SELECT test.ok(
  test.cash_out_into(:'player', test.finish_link('save', :'player', 'new'))
    = ARRAY['done', 'done'],
  'a save that arrives during a cash-out doesn''t deadlock');
SELECT test.ok(balance_cents = 100000, '  and tops up what was paid out')
FROM wallets WHERE user_id = :'player';

SELECT test.linked_player('save') AS player \gset
SELECT test.move(:'player', 'one', 'buyIn', 0, 0) \g /dev/null
SELECT test.ok(
  '40P01' = ANY (test.cash_out_into(:'player', format(
    'SELECT "id" FROM "user" WHERE "id" = %L FOR UPDATE; ', :'player')
    || test.lock(:'player'))),
  '  locking the user before the wallet does');

-- THE LAST GUESS UNDER EACH LIMIT
-- Each limit has one place left, and the other two have room.

CREATE FUNCTION test.guess(email text, ip text, limits text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('SELECT reserve_guess(%L, %L, now(), 900, %s); ', email, ip, limits);
$$;

CREATE FUNCTION test.unlocked_guess(email text, ip text, limits text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('INSERT INTO password_guesses (email, ip, guessed_at)
    SELECT %1$L, %2$L, now()
    FROM (VALUES (%3$s)) AS most (per_both, per_email, per_ip)
    WHERE (SELECT count(*) FROM password_guesses
        WHERE email = %1$L AND ip = %2$L) < per_both
      AND (SELECT count(*) FROM password_guesses WHERE email = %1$L) < per_email
      AND (SELECT count(*) FROM password_guesses WHERE ip = %2$L) < per_ip; ',
    email, ip, limits);
$$;

DELETE FROM password_guesses;
SELECT test.race(test.guess('a', '1', '1, 9, 9'), test.guess('a', '1', '1, 9, 9'))
  AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1,
  'of two guesses at the last place for an email and an IP, one is counted')
FROM password_guesses;

DELETE FROM password_guesses;
SELECT test.overlap(test.unlocked_guess('a', '1', '1, 9, 9'),
  test.unlocked_guess('a', '1', '1, 9, 9')) \g /dev/null
SELECT test.ok(count(*) = 2, '  without the lock, both are') FROM password_guesses;

DELETE FROM password_guesses;
SELECT test.race(test.guess('a', '1', '9, 1, 9'), test.guess('a', '2', '9, 1, 9'))
  AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1,
  'of two at the last place for an email, from two IPs, one is counted')
FROM password_guesses;

DELETE FROM password_guesses;
SELECT test.overlap(test.unlocked_guess('a', '1', '9, 1, 9'),
  test.unlocked_guess('a', '2', '9, 1, 9')) \g /dev/null
SELECT test.ok(count(*) = 2, '  without the lock, both are') FROM password_guesses;

DELETE FROM password_guesses;
SELECT test.race(test.guess('a', '1', '9, 9, 1'), test.guess('b', '1', '9, 9, 1'))
  AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1,
  'of two at the last place for an IP, at two emails, one is counted')
FROM password_guesses;

DELETE FROM password_guesses;
SELECT test.overlap(test.unlocked_guess('a', '1', '9, 9, 1'),
  test.unlocked_guess('b', '1', '9, 9, 1')) \g /dev/null
SELECT test.ok(count(*) = 2, '  without the lock, both are') FROM password_guesses;

DELETE FROM password_guesses;
SELECT test.overlap(test.guess('a', '1', '1, 1, 1'),
  test.guess('b', '2', '1, 1, 1')) \g /dev/null
SELECT test.ok(count(*) = 2, 'two with neither in common don''t wait for each other')
FROM password_guesses;

-- THE LAST EMAIL UNDER A LIMIT

CREATE FUNCTION test.send(inbox text, ip text, limits text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('SELECT reserve_email(%L, %L, now(), %s); ', inbox, ip, limits);
$$;

CREATE FUNCTION test.unlocked_send(inbox text, ip text, limits text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('INSERT INTO email_sends (inbox, ip, sent_at)
    SELECT %1$L, %2$L, now()
    FROM (VALUES (%3$s)) AS most (per_inbox_hour, per_inbox_day, per_ip_day, per_day)
    WHERE (SELECT count(*) FROM email_sends WHERE inbox = %1$L
        AND sent_at > now() - interval ''1 hour'') < per_inbox_hour
      AND (SELECT count(*) FROM email_sends WHERE inbox = %1$L) < per_inbox_day
      AND (SELECT count(*) FROM email_sends WHERE ip = %2$L) < per_ip_day
      AND (SELECT count(*) FROM email_sends) < per_day; ',
    inbox, ip, limits);
$$;

DELETE FROM email_sends;
SELECT test.race(test.send('a', '1', '1, 9, 9, 9'), test.send('a', '2', '1, 9, 9, 9'))
  AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1,
  'of two emails at the last place for an inbox, one is counted')
FROM email_sends;

DELETE FROM email_sends;
SELECT test.overlap(test.unlocked_send('a', '1', '1, 9, 9, 9'),
  test.unlocked_send('a', '2', '1, 9, 9, 9')) \g /dev/null
SELECT test.ok(count(*) = 2, '  without the lock, both are') FROM email_sends;

DELETE FROM email_sends;
SELECT test.race(test.send('a', '1', '9, 9, 9, 1'), test.send('b', '2', '9, 9, 9, 1'))
  AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1,
  'of two at the last place for everyone, to two inboxes, one is counted')
FROM email_sends;

DELETE FROM email_sends;
SELECT test.overlap(test.unlocked_send('a', '1', '9, 9, 9, 1'),
  test.unlocked_send('b', '2', '9, 9, 9, 1')) \g /dev/null
SELECT test.ok(count(*) = 2, '  without the lock, both are') FROM email_sends;

-- THE LAST TABLE UNDER EACH LIMIT

-- What each call answered, by the code it drew.
CREATE TABLE test.answers (code text, outcome text, table_code text);
GRANT INSERT ON test.answers TO aceface_worker;

CREATE FUNCTION test.make(
  code text, maker uuid, ip text, limits text, key uuid DEFAULT gen_random_uuid()
) RETURNS text LANGUAGE sql AS $$
  SELECT format('INSERT INTO test.answers
    SELECT %1$L, * FROM create_table(%1$L, %2$L, %3$L, %4$L, NULL, now(), %5$s); ',
    code, maker, ip, key, limits);
$$;

CREATE FUNCTION test.unlocked_make(
  code text, maker uuid, ip text, limits text, key uuid DEFAULT gen_random_uuid()
) RETURNS text LANGUAGE sql AS $$
  SELECT format('INSERT INTO live_tables (code, creator_id, ip, idempotency_key,
      created_at)
    SELECT %1$L, %2$L, %3$L, %4$L, now()
    FROM (VALUES (%5$s)) AS most (per_player, per_ip)
    WHERE NOT EXISTS (SELECT FROM live_tables
        WHERE creator_id = %2$L AND idempotency_key = %4$L)
      AND (SELECT count(*) FROM live_tables WHERE creator_id = %2$L) < per_player
      AND (SELECT count(*) FROM live_tables WHERE ip = %3$L) < per_ip
    ON CONFLICT (code) DO NOTHING; ',
    code, maker, ip, key, limits);
$$;

SELECT test.new_player(0) AS player, test.new_player(0) AS other \gset

DELETE FROM live_tables;
SELECT test.race(test.make('one', :'player', '1', '1, 9'),
  test.make('two', :'player', '2', '1, 9')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1 AND min(code) = 'one',
  'of two tables at a player''s last place, from two IPs, one is made')
FROM live_tables;
SELECT test.ok(outcome = 'tooManyTables', '  and the second hears of the limit')
FROM test.answers WHERE code = 'two';

DELETE FROM live_tables;
SELECT test.overlap(test.unlocked_make('one', :'player', '1', '1, 9'),
  test.unlocked_make('two', :'player', '2', '1, 9')) \g /dev/null
SELECT test.ok(count(*) = 2, '  without the lock, both are') FROM live_tables;

DELETE FROM live_tables;
SELECT test.race(test.make('one', :'player', '1', '9, 1'),
  test.make('two', :'other', '1', '9, 1')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1 AND min(code) = 'one',
  'of two at an IP''s last place, from two players, one is made')
FROM live_tables;

DELETE FROM live_tables;
SELECT test.overlap(test.unlocked_make('one', :'player', '1', '9, 1'),
  test.unlocked_make('two', :'other', '1', '9, 1')) \g /dev/null
SELECT test.ok(count(*) = 2, '  without the lock, both are') FROM live_tables;

DELETE FROM live_tables;
SELECT test.overlap(test.make('one', :'player', '1', '1, 1'),
  test.make('two', :'other', '2', '1, 1')) \g /dev/null
SELECT test.ok(count(*) = 2, 'two with neither in common don''t wait for each other')
FROM live_tables;

-- ONE REQUEST SENT TWICE
-- From two IPs, as when a phone changes networks, so only the player's lock can
-- hold the second.

DELETE FROM live_tables;
TRUNCATE test.answers;
SELECT gen_random_uuid() AS key \gset
SELECT test.race(test.make('one', :'player', '1', '9, 9', :'key'),
  test.make('two', :'player', '2', '9, 9', :'key')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1,
  'one request sent twice at once makes one table')
FROM live_tables;
SELECT test.ok(outcome = 'repeat' AND table_code = 'one', '  and both get its code')
FROM test.answers WHERE code = 'two';

DELETE FROM live_tables;
SELECT test.race(test.unlocked_make('one', :'player', '1', '9, 9', :'key'),
  test.unlocked_make('two', :'player', '2', '9, 9', :'key')) AS outcome \gset
SELECT test.ok(:'outcome' = '23505', '  without the lock, the second fails');

-- TWO PLAYERS WHO DRAW ONE CODE
-- The primary key holds the second, with no lock to take.

DELETE FROM live_tables;
TRUNCATE test.answers;
SELECT test.race(test.make('one', :'player', '1', '9, 9'),
  test.make('one', :'other', '2', '9, 9')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done'
    AND array_agg(answers.outcome ORDER BY answers.outcome) = ARRAY['codeTaken', 'made'],
  'of two players who draw one code at once, the second has to draw again')
FROM test.answers;

-- A VISIT AND A CLEANUP
-- Neither takes a lock of its own. Both write the table's row, so the second
-- waits, and then checks its WHERE against what the first left.

CREATE FUNCTION test.visit(code text, player uuid) RETURNS text
LANGUAGE sql AS $$
  SELECT format('WITH visited AS (
      UPDATE live_tables SET last_visit_at = now() WHERE code = %1$L RETURNING code
    ), noted AS (
      INSERT INTO table_visits (user_id, code) SELECT %2$L, code FROM visited
      ON CONFLICT DO NOTHING
    )
    INSERT INTO test.answers
    SELECT %1$L, EXISTS (SELECT FROM visited); ', code, player);
$$;

CREATE FUNCTION test.remove_table(code text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('DELETE FROM live_tables
    WHERE code = %L AND last_visit_at <= now() - interval ''1 day''; ', code);
$$;

-- Only 'old', made two days ago and last visited then or never.
CREATE FUNCTION test.old_table(maker uuid, last_visit_at timestamptz) RETURNS void
LANGUAGE sql AS $$
  DELETE FROM live_tables;
  TRUNCATE test.answers;
  INSERT INTO live_tables (code, creator_id, ip, idempotency_key, created_at,
    last_visit_at)
  VALUES ('old', maker, '1', gen_random_uuid(), now() - interval '2 days',
    last_visit_at);
$$;

SELECT test.old_table(:'player', NULL) \g /dev/null
SELECT test.race(test.visit('old', :'other'),
  test.make('new', :'player', '1', '9, 9')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1 AND count(user_id) = 1,
  'a table that''s being opened is kept by a cleanup of unopened ones')
FROM live_tables LEFT JOIN table_visits USING (code) WHERE code = 'old';

SELECT test.old_table(:'player', NULL) \g /dev/null
SELECT test.race(test.make('new', :'player', '1', '9, 9'),
  test.visit('old', :'other')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND outcome = 'false',
  '  and one that arrives during the cleanup finds no table')
FROM test.answers WHERE code = 'old';

SELECT test.old_table(:'player', now() - interval '2 days') \g /dev/null
SELECT test.race(test.visit('old', :'other'), test.remove_table('old'))
  AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1 AND count(user_id) = 1,
  'a table someone comes back to is kept by its own removal')
FROM live_tables LEFT JOIN table_visits USING (code) WHERE code = 'old';

SELECT test.old_table(:'player', now() - interval '2 days') \g /dev/null
SELECT test.race(test.remove_table('old'), test.visit('old', :'other'))
  AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND outcome = 'false',
  '  and one that arrives during the removal finds no table')
FROM test.answers WHERE code = 'old';

-- LOBBIES
-- Three people fill one, new ones have ten free seats, and under five is low.

-- Each function without its lock, made from its own source. If the lock's line
-- ever changes, it stays in and the races without it fail.
SELECT replace(replace(pg_get_functiondef(oid),
    'FUNCTION public.', 'FUNCTION test.unlocked_'),
    'PERFORM pg_advisory_xact_lock(6, hashtext(p_deployment));', '')
FROM pg_proc WHERE proname IN ('place_in_lobby', 'close_lobby') \gexec

CREATE TABLE test.placements (new_code text, lobby_code text);
GRANT INSERT ON test.placements TO aceface_worker;

CREATE FUNCTION test.place(new_code text, player uuid, prefix text DEFAULT 'public.')
RETURNS text LANGUAGE sql AS $$
  SELECT format('INSERT INTO test.placements
    SELECT %1$L, lobby_code FROM %3$splace_in_lobby(''here'', %2$L, NULL, ''{}'',
      %1$L, 10, 3, 5, now() - interval ''2 hours'', now()); ', new_code, player, prefix);
$$;

CREATE FUNCTION test.close_lobby(code text, prefix text DEFAULT 'public.')
RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT %2$sclose_lobby(''here'', %1$L,
    now() - interval ''2 minutes'', 3, 5); ', code, prefix);
$$;

-- Only these lobbies, each opened an hour ago with ten free seats.
CREATE FUNCTION test.open_lobbies(codes text[], people integer) RETURNS void
LANGUAGE sql AS $$
  DELETE FROM lobbies;
  TRUNCATE test.placements;
  INSERT INTO lobbies (code, deployment, people, free_seats, opened_at, last_visit_at)
  SELECT code, 'here', people, 10, now() - interval '1 hour', now() - interval '1 hour'
  FROM unnest(codes) AS code;
$$;

-- TWO PLAYERS WITH NO LOBBY OPEN

SELECT test.open_lobbies('{}', 0) \g /dev/null
SELECT test.race(test.place('one', :'player'), test.place('two', :'other'))
  AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1 AND min(code) = 'one'
    AND min(people) = 2,
  'of two players with no lobby open, one opens it and both go there')
FROM lobbies;

SELECT test.open_lobbies('{}', 0) \g /dev/null
SELECT test.overlap(test.place('one', :'player', 'test.unlocked_'),
  test.place('two', :'other', 'test.unlocked_')) \g /dev/null
SELECT test.ok(count(*) = 2, '  without the lock, each opens one') FROM lobbies;

-- THE LAST PLACE IN A LOBBY

SELECT test.open_lobbies('{old}', 2) \g /dev/null
SELECT test.race(test.place('one', :'player'), test.place('two', :'other'))
  AS outcome \gset
SELECT test.ok(:'outcome' = 'done'
    AND array_agg(code || ' ' || people ORDER BY code DESC) = ARRAY['one 1', 'old 3'],
  'of two players at a lobby''s last place, the second goes to the next')
FROM lobbies;

SELECT test.open_lobbies('{old}', 2) \g /dev/null
SELECT test.race(test.place('one', :'player', 'test.unlocked_'),
  test.place('two', :'other', 'test.unlocked_')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND people = 4, '  without the lock, both get it')
FROM lobbies WHERE code = 'old';

-- THE LAST TWO LOBBIES CLOSING

SELECT test.open_lobbies('{one,two}', 0) \g /dev/null
SELECT test.race(test.close_lobby('one'), test.close_lobby('two')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1 AND min(code) = 'two',
  'of the last two lobbies closing at once, one stays')
FROM lobbies;

SELECT test.open_lobbies('{one,two}', 0) \g /dev/null
SELECT test.overlap(test.close_lobby('one', 'test.unlocked_'),
  test.close_lobby('two', 'test.unlocked_')) \g /dev/null
SELECT test.ok(count(*) = 0, '  without the lock, neither does') FROM lobbies;

-- A PLAYER SENT TO A LOBBY AS IT CLOSES
-- With all else equal it's the first by its code.

SELECT test.open_lobbies('{first,second}', 0) \g /dev/null
SELECT test.race(test.place('new', :'player'), test.close_lobby('first'))
  AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1 AND min(people) = 1,
  'a lobby someone is on their way to doesn''t close')
FROM lobbies JOIN lobby_visits ON lobby_code = code AND object_name = code
WHERE code = 'first';

SELECT test.open_lobbies('{first,second}', 0) \g /dev/null
SELECT test.race(test.close_lobby('first'), test.place('new', :'player'))
  AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND lobby_code = 'second',
  '  and one who arrives during the close goes to another')
FROM test.placements;

SELECT test.open_lobbies('{first,second}', 0) \g /dev/null
SELECT test.race(test.close_lobby('first', 'test.unlocked_'),
  test.place('new', :'player', 'test.unlocked_')) AS outcome \gset
SELECT test.ok(:'outcome' = '23503',
  '  without the lock, they''re sent to the one that closed, and it fails');

-- A PLAYER ON THEIR WAY TO A TABLE AS ITS LOBBY CLOSES
-- A visit takes no lock but the row's, as at a table a player made.

CREATE FUNCTION test.visit_lobby_table(lobby text, player uuid) RETURNS text
LANGUAGE sql AS $$
  SELECT format('WITH visited AS (
      UPDATE lobbies SET last_visit_at = now() WHERE code = %1$L RETURNING code
    ), noted AS (
      INSERT INTO lobby_visits (user_id, object_name, lobby_code)
      SELECT %2$L, %1$L || ''-roulette-1'', code FROM visited
      ON CONFLICT DO NOTHING
    )
    INSERT INTO test.placements SELECT NULL, code FROM visited; ', lobby, player);
$$;

SELECT test.open_lobbies('{first,second}', 0) \g /dev/null
SELECT test.race(test.visit_lobby_table('first', :'player'),
  test.close_lobby('first')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1,
  'a lobby whose table someone is on their way to doesn''t close')
FROM lobbies WHERE code = 'first';

SELECT test.open_lobbies('{first,second}', 0) \g /dev/null
SELECT test.race(test.close_lobby('first'),
  test.visit_lobby_table('first', :'player')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 0,
  '  and one who arrives during the close finds no table')
FROM test.placements;

-- A PLAYER ON THEIR WAY TO THE LOBBY THEY ASKED FOR AS IT CLOSES
-- They take no lock but the row's either.

CREATE FUNCTION test.visit_lobby(lobby text, player uuid) RETURNS text
LANGUAGE sql AS $$
  SELECT format('WITH visited AS (
      UPDATE lobbies SET last_visit_at = now() WHERE code = %1$L RETURNING code
    ), noted AS (
      INSERT INTO lobby_visits (user_id, object_name, lobby_code)
      SELECT %2$L, code, code FROM visited
      ON CONFLICT DO NOTHING
    )
    INSERT INTO test.placements SELECT NULL, code FROM visited; ', lobby, player);
$$;

SELECT test.open_lobbies('{first,second}', 0) \g /dev/null
SELECT test.race(test.visit_lobby('first', :'player'),
  test.close_lobby('first')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1,
  'a lobby someone who asked for it is on their way to doesn''t close')
FROM lobbies WHERE code = 'first';

SELECT test.open_lobbies('{first,second}', 0) \g /dev/null
SELECT test.race(test.close_lobby('first'),
  test.visit_lobby('first', :'player')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 0,
  '  and one who arrives during the close finds no lobby')
FROM test.placements;

-- A PLAYER ON THEIR WAY TO A TABLE AS ITS LOBBY IS TAKEN AWAY AS LOST

SELECT test.open_lobbies('{first,second}', 0) \g /dev/null
UPDATE lobbies SET last_visit_at = now() - interval '3 hours' WHERE code = 'first';
UPDATE lobbies SET people = 1 WHERE code = 'second';
SELECT test.race(test.visit_lobby_table('first', :'player'),
  test.place('new', :'other')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1,
  'a lost lobby whose table someone is on their way to stays')
FROM lobbies WHERE code = 'first';

SELECT test.open_lobbies('{first,second}', 0) \g /dev/null
UPDATE lobbies SET last_visit_at = now() - interval '3 hours' WHERE code = 'first';
UPDATE lobbies SET people = 1 WHERE code = 'second';
SELECT test.race(test.place('new', :'other'),
  test.visit_lobby_table('first', :'player')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 0,
  '  and one who arrives as it goes finds no table')
FROM test.placements WHERE new_code IS NULL;

-- A PLAYER ON THEIR WAY TO THE LOBBY THEY ASKED FOR AS IT IS TAKEN AWAY AS LOST

SELECT test.open_lobbies('{first,second}', 0) \g /dev/null
UPDATE lobbies SET last_visit_at = now() - interval '3 hours' WHERE code = 'first';
UPDATE lobbies SET people = 1 WHERE code = 'second';
SELECT test.race(test.visit_lobby('first', :'player'),
  test.place('new', :'other')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1,
  'a lost lobby someone who asked for it is on their way to stays')
FROM lobbies WHERE code = 'first';

SELECT test.open_lobbies('{first,second}', 0) \g /dev/null
UPDATE lobbies SET last_visit_at = now() - interval '3 hours' WHERE code = 'first';
UPDATE lobbies SET people = 1 WHERE code = 'second';
SELECT test.race(test.place('new', :'other'),
  test.visit_lobby('first', :'player')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 0,
  '  and one who arrives as it goes finds no lobby')
FROM test.placements WHERE new_code IS NULL;

-- THE LAST LOBBY UNDER EACH OF A HOST'S LIMITS

SELECT replace(replace(replace(pg_get_functiondef(oid),
    'FUNCTION public.', 'FUNCTION test.unlocked_'),
    'PERFORM pg_advisory_xact_lock(7, hashtext(p_host_id::text));', ''),
    'PERFORM pg_advisory_xact_lock(8, hashtext(p_host_ip));', '')
FROM pg_proc WHERE proname = 'create_lobby' \gexec

CREATE FUNCTION test.host(
  code text, host uuid, ip text, limits text, key uuid DEFAULT gen_random_uuid(),
  prefix text DEFAULT 'public.'
) RETURNS text LANGUAGE sql AS $$
  SELECT format('INSERT INTO test.answers
    SELECT %1$L, * FROM %6$screate_lobby(''here'', %1$L, %2$L, %3$L, %4$L, NULL,
      ''{blackjack}'', 8, now(), %5$s); ', code, host, ip, key, limits, prefix);
$$;

CREATE FUNCTION test.unlocked_host(
  code text, host uuid, ip text, limits text, key uuid DEFAULT gen_random_uuid()
) RETURNS text LANGUAGE sql AS $$
  SELECT test.host(code, host, ip, limits, key, 'test.unlocked_');
$$;

CREATE FUNCTION test.no_lobbies() RETURNS void LANGUAGE sql AS $$
  DELETE FROM lobbies;
  TRUNCATE test.answers, test.placements;
$$;

SELECT test.new_host() AS host, test.new_host() AS other_host \gset

SELECT test.no_lobbies() \g /dev/null
SELECT test.race(test.host('one', :'host', '1', '1, 9'),
  test.host('two', :'host', '2', '1, 9')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1 AND min(code) = 'one',
  'of two lobbies at a host''s last place, from two IPs, one is made')
FROM lobbies;
SELECT test.ok(outcome = 'tooManyLobbies', '  and the second hears of the limit')
FROM test.answers WHERE code = 'two';

SELECT test.no_lobbies() \g /dev/null
SELECT test.overlap(test.unlocked_host('one', :'host', '1', '1, 9'),
  test.unlocked_host('two', :'host', '2', '1, 9')) \g /dev/null
SELECT test.ok(count(*) = 2, '  without the lock, both are') FROM lobbies;

SELECT test.no_lobbies() \g /dev/null
SELECT test.race(test.host('one', :'host', '1', '9, 1'),
  test.host('two', :'other_host', '1', '9, 1')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1 AND min(code) = 'one',
  'of two at an IP''s last place, from two hosts, one is made')
FROM lobbies;

SELECT test.no_lobbies() \g /dev/null
SELECT test.overlap(test.unlocked_host('one', :'host', '1', '9, 1'),
  test.unlocked_host('two', :'other_host', '1', '9, 1')) \g /dev/null
SELECT test.ok(count(*) = 2, '  without the lock, both are') FROM lobbies;

-- ONE REQUEST FOR A LOBBY SENT TWICE
-- From two IPs, so only the host's lock can hold the second.

SELECT gen_random_uuid() AS key \gset
SELECT test.no_lobbies() \g /dev/null
SELECT test.race(test.host('one', :'host', '1', '9, 9', :'key'),
  test.host('two', :'host', '2', '9, 9', :'key')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1,
  'one request sent twice at once makes one lobby')
FROM lobbies;
SELECT test.ok(outcome = 'repeat' AND table_code = 'one', '  and both get its code')
FROM test.answers WHERE code = 'two';

SELECT test.no_lobbies() \g /dev/null
SELECT test.race(test.unlocked_host('one', :'host', '1', '9, 9', :'key'),
  test.unlocked_host('two', :'host', '2', '9, 9', :'key')) AS outcome \gset
SELECT test.ok(:'outcome' = '23505', '  without the lock, the second fails');

-- A GUEST WHOSE SAVE LANDS WHILE THEIR REQUEST WAITS

SELECT test.no_lobbies(), test.new_player(0) AS guest \gset
SELECT test.race(format('SELECT pg_advisory_xact_lock(7, hashtext(%1$L));
    UPDATE "user" SET "isAnonymous" = false WHERE "id" = %1$L; ', :'guest'),
  test.host('one', :'guest', '1', '9, 9')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND outcome = 'made',
  'whether a host is saved is read after the locks')
FROM test.answers;

-- A HOST AND A PLACING THAT DRAW ONE CODE
-- They share no lock, and the primary key holds whichever is second.

SELECT test.no_lobbies() \g /dev/null
SELECT test.race(test.place('one', :'player'), test.host('one', :'host', '1', '9, 9'))
  AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND outcome = 'codeTaken',
  'a host who draws the code a placing just did has to draw again')
FROM test.answers;

SELECT test.no_lobbies() \g /dev/null
SELECT test.race(test.host('one', :'host', '1', '9, 9'), test.place('one', :'player'))
  AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND lobby_code IS NULL,
  '  and so does a placing that draws a host''s')
FROM test.placements;

-- A PLAYER ON THEIR WAY TO A TABLE AS ITS HOSTED LOBBY IS TAKEN AWAY AS LOST

CREATE FUNCTION test.lost_hosted_lobby(host uuid) RETURNS void
LANGUAGE sql AS $$
  SELECT test.open_lobbies('{second}', 1);
  INSERT INTO lobbies (code, deployment, free_seats, opened_at, last_visit_at,
    host_id, host_ip, request_key, games)
  VALUES ('first', 'here', 8, now() - interval '2 days', now() - interval '2 days',
    host, '1', gen_random_uuid(), '{roulette}');
$$;

SELECT test.lost_hosted_lobby(:'host') \g /dev/null
SELECT test.race(test.visit_lobby_table('first', :'player'),
  test.place('new', :'other')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1,
  'a lost hosted lobby whose table someone is on their way to stays')
FROM lobbies WHERE code = 'first';

SELECT test.lost_hosted_lobby(:'host') \g /dev/null
SELECT test.race(test.place('new', :'other'),
  test.visit_lobby_table('first', :'player')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 0,
  '  and one who arrives as it goes finds no table')
FROM test.placements WHERE new_code IS NULL;

-- A PLAYER ON THEIR WAY TO THE HOSTED LOBBY THEY ASKED FOR AS IT IS TAKEN AWAY AS LOST

SELECT test.lost_hosted_lobby(:'host') \g /dev/null
SELECT test.race(test.visit_lobby('first', :'player'),
  test.place('new', :'other')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1,
  'a lost hosted lobby someone who asked for it is on their way to stays')
FROM lobbies WHERE code = 'first';

SELECT test.lost_hosted_lobby(:'host') \g /dev/null
SELECT test.race(test.place('new', :'other'),
  test.visit_lobby('first', :'player')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 0,
  '  and one who arrives as it goes finds no lobby')
FROM test.placements WHERE new_code IS NULL;
