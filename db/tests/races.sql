-- Run as postgres, which only directs. Each transaction is on a connection of
-- the Worker's own, and test.race commits the first once the second waits for it.
-- A race that needs a lock is run again without it, and has to go wrong or fail.

SET statement_timeout = '30s';
SELECT test.connect('a', 'aceface_worker') \g /dev/null
SELECT test.connect('b', 'aceface_worker') \g /dev/null
SELECT test.connect('c', 'aceface_worker') \g /dev/null
SELECT test.connect('admin', 'postgres') \g /dev/null

-- The movements, as they are in queries.sql, with the lock on its own.
CREATE FUNCTION test.lock(player uuid) RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT lock_wallets(ARRAY[%L]::uuid[]); ', player);
$$;

CREATE FUNCTION test.buy_in(player uuid, sitting text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('INSERT INTO ledger (user_id, table_code, ref, kind,
      balance_change_cents, debt_change_cents)
    SELECT user_id, ''main'', %2$L, ''buyIn'', -balance_cents, 0 FROM wallets
    WHERE user_id = %1$L
      AND NOT EXISTS (SELECT FROM open_sittings
        WHERE open_sittings.user_id = wallets.user_id)
      AND NOT EXISTS (SELECT FROM ledger WHERE ledger.user_id = wallets.user_id
        AND table_code = ''main'' AND ref = %2$L AND kind = ''refund''); ',
    player, sitting);
$$;

CREATE FUNCTION test.refund(player uuid, sitting text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('INSERT INTO ledger (user_id, table_code, ref, kind,
      balance_change_cents, debt_change_cents)
    SELECT %1$L, ''main'', %2$L, ''refund'', coalesce((
      SELECT -balance_change_cents FROM ledger WHERE user_id = %1$L
        AND table_code = ''main'' AND ref = %2$L AND kind = ''buyIn''), 0), 0; ',
    player, sitting);
$$;

CREATE FUNCTION test.marker(player uuid, key text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('INSERT INTO ledger (user_id, table_code, ref, kind,
      balance_change_cents, debt_change_cents)
    SELECT user_id, ''wallet'', %2$L, ''marker'', 100000, 100000 FROM wallets
    WHERE user_id = %1$L AND balance_cents < 100
      AND NOT EXISTS (SELECT FROM open_sittings
        WHERE open_sittings.user_id = wallets.user_id); ',
    player, key);
$$;

-- TWO BUY-INS

SELECT test.new_player(100000) AS player \gset
SELECT test.race(test.lock(:'player') || test.buy_in(:'player', 'one'),
  test.lock(:'player') || test.buy_in(:'player', 'two')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1 AND min(ref) = 'one'
    AND min(balance_change_cents) = -100000,
  'of two buy-ins the first takes the money, and the second takes nothing')
FROM ledger WHERE user_id = :'player' AND kind = 'buyIn';

SELECT test.new_player(100000) AS player \gset
SELECT test.race(test.buy_in(:'player', 'one'), test.buy_in(:'player', 'two'))
  AS outcome \gset
SELECT test.ok(:'outcome' = '23514',
  '  without the lock, the second passes its check and fails as an overdraft');

SELECT test.new_player(100000) AS player \gset
SELECT test.race(test.lock(:'player') || test.buy_in(:'player', 'one'),
  test.lock(:'player') || test.buy_in(:'player', 'one')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND count(*) = 1,
  'one buy-in sent twice at once is taken once')
FROM ledger WHERE user_id = :'player' AND kind = 'buyIn';

-- TWO MARKERS

SELECT test.new_player(0) AS player \gset
SELECT test.race(test.lock(:'player') || test.marker(:'player', 'one'),
  test.lock(:'player') || test.marker(:'player', 'two')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND debt_cents = 100000,
  'of two markers only the first is lent')
FROM wallets WHERE user_id = :'player';

SELECT test.new_player(0) AS player \gset
SELECT test.race(test.marker(:'player', 'one'), test.marker(:'player', 'two'))
  AS outcome \gset
SELECT test.ok(debt_cents = 200000, '  without the lock, both are lent')
FROM wallets WHERE user_id = :'player';

-- A BUY-IN AND ITS REFUND

SELECT test.new_player(100000) AS player \gset
SELECT test.race(test.lock(:'player') || test.refund(:'player', 'one'),
  test.lock(:'player') || test.buy_in(:'player', 'one')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND balance_cents = 100000,
  'a buy-in that arrives during its refund takes nothing')
FROM wallets WHERE user_id = :'player';

SELECT test.new_player(100000) AS player \gset
SELECT test.race(test.refund(:'player', 'one'), test.buy_in(:'player', 'one'))
  AS outcome \gset
SELECT test.ok(:'outcome' = '23514' AND balance_cents = 100000,
  '  without the lock, it fails and leaves the wallet whole')
FROM wallets WHERE user_id = :'player';

SELECT test.new_player(100000) AS player \gset
SELECT test.race(test.lock(:'player') || test.buy_in(:'player', 'one'),
  test.lock(:'player') || test.refund(:'player', 'one')) AS outcome \gset
SELECT test.ok(:'outcome' = 'done' AND balance_cents = 100000,
  'a refund that arrives during its buy-in gives the money back')
FROM wallets WHERE user_id = :'player';

SELECT test.new_player(100000) AS player \gset
SELECT test.race(test.buy_in(:'player', 'one'), test.refund(:'player', 'one'))
  AS outcome \gset
SELECT test.ok(:'outcome' = '23514' AND balance_cents = 0,
  '  without the lock, it finds no buy-in, and fails')
FROM wallets WHERE user_id = :'player';
SELECT test.ok(count(*) = 1, '  which leaves the sitting open')
FROM open_sittings WHERE user_id = :'player';
SELECT test.run('b', test.refund(:'player', 'one')) \g /dev/null
SELECT test.ok(balance_cents = 100000, '  and trying again gives the money back')
FROM wallets WHERE user_id = :'player';

-- AN EARLY CASH-OUT AND A REFUND

CREATE FUNCTION test.early_cash_out(player uuid, sitting text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('SELECT test.move(%L, %L, ''earlyCashOut'', 60000, 0); ',
    player, sitting);
$$;

SELECT test.new_player(100000) AS player \gset
SELECT test.move(:'player', 'one', 'buyIn', -100000, 0) \g /dev/null
SELECT test.race(test.lock(:'player') || test.early_cash_out(:'player', 'one'),
  test.lock(:'player') || test.refund(:'player', 'one')) AS outcome \gset
SELECT test.ok(:'outcome' = '23514' AND balance_cents = 60000,
  'a refund that arrives during an early cash-out fails')
FROM wallets WHERE user_id = :'player';

SELECT test.new_player(100000) AS player \gset
SELECT test.move(:'player', 'one', 'buyIn', -100000, 0) \g /dev/null
SELECT test.race(test.early_cash_out(:'player', 'one'), test.refund(:'player', 'one'))
  AS outcome \gset
SELECT test.ok(:'outcome' = '23514' AND balance_cents = 60000,
  '  and without the lock too')
FROM wallets WHERE user_id = :'player';

SELECT test.new_player(100000) AS player \gset
SELECT test.move(:'player', 'one', 'buyIn', -100000, 0) \g /dev/null
SELECT test.race(test.lock(:'player') || test.refund(:'player', 'one'),
  test.lock(:'player') || test.early_cash_out(:'player', 'one')) AS outcome \gset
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

CREATE FUNCTION test.lock_both_ways(lock_function text, low uuid, high uuid)
RETURNS text[] LANGUAGE plpgsql AS $$
DECLARE
  lock_both text := 'BEGIN; SELECT %s(ARRAY[%L, %L]::uuid[]); COMMIT;';
BEGIN
  PERFORM test.run('c', 'BEGIN; ' || test.lock(low));
  PERFORM test.start('a', format(lock_both, lock_function, low, high));
  PERFORM test.wait_until_blocked('a', 'c');
  PERFORM test.start('b', format(lock_both, lock_function, high, low));
  PERFORM test.wait_until_blocked('b', 'a');
  PERFORM test.run('c', 'COMMIT;');
  RETURN ARRAY[test.finish('a'), test.finish('b')];
END;
$$;

SELECT test.new_player(0) AS low \gset
SELECT test.new_player(0) AS high \gset
SELECT test.ok(
  test.lock_both_ways('lock_wallets', :'low', :'high') = ARRAY['done', 'done'],
  'lock_wallets on the same players in opposite orders doesn''t deadlock');
SELECT test.ok(
  '40P01' = ANY (
    test.lock_both_ways('test.lock_wallets_as_given', :'low', :'high')),
  '  locking them in the order given does');

-- SAVING ROUNDS

SELECT test.new_player(0) AS player \gset
SELECT uuidv7() AS instance \gset
SELECT test.run('a', 'BEGIN; ' || test.lock(:'player')) \g /dev/null
SELECT test.start('b', 'SET lock_timeout = ''1s''; ' || format(
  'SELECT test.save_round(%L, 10, %L); RESET lock_timeout;',
  :'instance', :'player')) \g /dev/null
SELECT test.finish('b') AS outcome \gset
SELECT test.run('a', 'COMMIT;') \g /dev/null
SELECT test.ok(:'outcome' = 'done', 'a round is saved while its player''s wallet is locked');

SELECT test.run('admin', format(
  'BEGIN; SELECT user_id FROM wallets WHERE user_id = %L FOR UPDATE;',
  :'player')) \g /dev/null
SELECT test.start('b', format('SELECT test.save_round(%L, 11, %L);',
  :'instance', :'player')) \g /dev/null
SELECT test.wait_until_blocked('b', 'admin') \g /dev/null
SELECT test.run('admin', 'COMMIT;') \g /dev/null
SELECT test.finish('b') AS outcome \gset
SELECT test.ok(:'outcome' = 'done', '  with FOR UPDATE and not NO KEY, it has to wait');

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
