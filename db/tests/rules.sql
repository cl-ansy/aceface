-- Run as aceface_worker. :player_rounds, :refund, :cash_out, :visit_table,
-- :remove_table, :visit_lobby_table, :stats_from_history and
-- :game_stats_from_history are the queries of those names in queries.sql, which
-- run.sh passes in.

SELECT test.ok(current_user = 'aceface_worker', 'these run as the Worker');

SELECT test.fails('SELECT added_later()', '42501',
  'a function the owner adds later is closed to the Worker');
SELECT test.ok(count(*) = 0, 'no function of the owner''s is open to everyone')
FROM pg_proc
WHERE proowner = 'aceface_owner'::regrole
  AND EXISTS (
    SELECT FROM aclexplode(coalesce(proacl, acldefault('f', proowner)))
    WHERE grantee = 0
  );

-- THE WORKER CAN ONLY ADD TO THE LEDGER

SELECT test.new_player(100000) AS player \gset

SELECT test.fails(statement, '42501', what)
FROM (VALUES
  ('UPDATE ledger SET balance_change_cents = 1', 'the ledger can''t be updated'),
  ('DELETE FROM ledger', 'the ledger can''t be deleted from'),
  ('TRUNCATE ledger', 'the ledger can''t be emptied'),
  ('UPDATE wallets SET balance_cents = 1', 'a wallet can''t be updated'),
  ('DELETE FROM wallets', 'a wallet can''t be deleted'),
  ('INSERT INTO wallets (user_id) VALUES (uuidv7())', 'a wallet can''t be inserted'),
  ('SELECT FROM wallets FOR UPDATE', 'a wallet can''t be locked but by lock_wallets'),
  ('INSERT INTO table_sessions VALUES (uuidv7(), uuidv7(), ''main'', now())',
    'a table session can''t be inserted'),
  ('UPDATE table_sessions SET closed_at = now()', 'a table session can''t be updated'),
  ('DELETE FROM table_sessions', 'a table session can''t be deleted'),
  ('INSERT INTO player_stats VALUES (uuidv7(), 0, 0)',
    'player_stats can''t be inserted into'),
  ('UPDATE player_stats SET net_worth_cents = 1', 'player_stats can''t be updated'),
  ('DELETE FROM player_stats', 'player_stats can''t be deleted from'),
  ('INSERT INTO game_stats VALUES (uuidv7(), ''roulette'', 0, 0, 0, 0, 0, 0, 0)',
    'game_stats can''t be inserted into'),
  ('UPDATE game_stats SET rounds = 1', 'game_stats can''t be updated'),
  ('DELETE FROM game_stats', 'game_stats can''t be deleted from')
) AS forbidden (statement, what);

SELECT test.fails(
  format('INSERT INTO ledger (user_id, table_code, ref, kind,
      balance_change_cents, debt_change_cents, %I)
    OVERRIDING SYSTEM VALUE VALUES (%L, ''wallet'', ''x'', ''grant'', 1, 0, %s)',
    column_name, :'player', value),
  '42501', format('a ledger insert can''t set %s', column_name))
FROM (VALUES ('id', '1'), ('balance_after_cents', '1'),
  ('debt_after_cents', '1'), ('created_at', 'now()')
) AS forbidden (column_name, value);

-- A ROW IN THE LEDGER MOVES THE MONEY, ONCE

SELECT test.new_player(100000) AS player \gset
SELECT test.move(:'player', 'key', 'grant', 500, 0) \g /dev/null
SELECT test.move(:'player', 'key', 'grant', 500, 0) \g /dev/null
SELECT test.move(:'player', 'key', 'grant', 700, 0) \g /dev/null
SELECT test.ok(balance_cents = 100500, 'a repeated ref moves nothing')
FROM wallets WHERE user_id = :'player';
SELECT test.ok(count(*) = 1, 'a repeated ref adds no row')
FROM ledger WHERE user_id = :'player' AND ref = 'key';

-- A player's table sessions, each with the kinds of its rows in the ledger, and the
-- kind it closed with.
CREATE FUNCTION pg_temp.sessions(player uuid) RETURNS text
LANGUAGE sql AS $$
  SELECT string_agg(concat_ws(' ', table_code, kinds, 'closed by ' || closing),
    ', ' ORDER BY opened_at)
  FROM table_sessions
  CROSS JOIN LATERAL (
    SELECT string_agg(kind, ' ' ORDER BY ledger.id) AS kinds,
      min(kind) FILTER (WHERE created_at = closed_at) AS closing
    FROM ledger WHERE table_session_id = table_sessions.id
  ) AS moved
  WHERE table_sessions.user_id = player;
$$;

SELECT test.move(:'player', 'one', 'buyIn', -100500, 0) \g /dev/null
SELECT test.ok(
  table_session_id::text = test.session(:'player', 'one')
    AND table_sessions.table_code = 'main' AND opened_at = created_at
    AND closed_at IS NULL,
  'a buy-in opens a table session, with its ref for an id')
FROM table_sessions JOIN ledger ON table_session_id = table_sessions.id
WHERE table_sessions.user_id = :'player';
SELECT test.move(:'player', 'one', 'earlyCashOut', 100, 0) \g /dev/null
SELECT test.ok(pg_temp.sessions(:'player') = 'main buyIn earlyCashOut',
  'an early cash-out leaves it open');
SELECT test.move(:'player', 'one', 'cashOut', 0, 0) \g /dev/null
SELECT test.ok(
  pg_temp.sessions(:'player') = 'main buyIn earlyCashOut cashOut closed by cashOut',
  'a cash-out closes it, even one of nothing');

-- A REFUND IS WHAT ITS BUY-IN TOOK

SELECT test.new_player(100000) AS player \gset
SELECT test.fails(format('SELECT test.move(%L, ''none'', ''refund'', 1, 0)', :'player'),
  '23514', 'a refund with no buy-in can''t give anything');
SELECT test.move(:'player', 'none', 'refund', 0, 0) \g /dev/null
SELECT test.ok(count(*) = 1 AND count(table_session_id) = 0,
  'a refund of nothing is kept, with no table session')
FROM ledger WHERE user_id = :'player' AND kind = 'refund';
SELECT test.ok(count(*) = 0, 'and makes none')
FROM table_sessions WHERE user_id = :'player';
SELECT test.fails(format('SELECT test.move(%L, ''none'', ''buyIn'', -100000, 0)', :'player'),
  '23514', 'a buy-in that comes after its refund fails');
SELECT test.move(:'player', 'one', 'buyIn', -100000, 0) \g /dev/null
SELECT test.fails(format('SELECT test.move(%L, ''one'', ''refund'', %s, 0)', :'player', cents),
  '23514', format('a refund of %s for a buy-in of 100000 fails', cents))
FROM (VALUES (-1), (0), (99999), (100001)) AS wrong (cents);
SELECT test.move(:'player', 'one', 'refund', 100000, 0) \g /dev/null
SELECT test.move(:'player', 'one', 'refund', 100000, 0) \g /dev/null
SELECT test.move(:'player', 'one', 'buyIn', -100000, 0) \g /dev/null
SELECT test.ok(balance_cents = 100000,
  'the right amount goes back once, and sending either again changes nothing')
FROM wallets WHERE user_id = :'player';
SELECT test.ok(pg_temp.sessions(:'player') = 'main buyIn refund closed by refund',
  'a refund closes its table session');

-- MONEY COMES BACK ONLY FROM AN OPEN TABLE SESSION

SELECT test.new_player(100000) AS player \gset
SELECT test.fails(format('SELECT test.move(%L, ''none'', %L, 0, 0)', :'player', kind),
  '23514', format('%s with no buy-in fails', kind))
FROM (VALUES ('earlyCashOut'), ('cashOut')) AS payouts (kind);

SELECT test.move(:'player', 'one', 'buyIn', -100000, 0) \g /dev/null
SELECT test.new_player(0) AS stranger \gset
SELECT test.fails(
  format('INSERT INTO ledger (user_id, table_code, ref, kind, balance_change_cents,
    debt_change_cents) VALUES (%L, %L, %L, ''cashOut'', 1, 0)', player, table_code,
    test.session(:'player', 'one')),
  '23514', format('a cash-out %s fails', what))
FROM (VALUES (:'stranger', 'main', 'from another player''s table session'),
  (:'player', 'roulette', 'from a table session at another table')
) AS wrong (player, table_code, what);
SELECT test.move(:'player', 'one', 'earlyCashOut', 60000, 0) \g /dev/null
SELECT test.move(:'player', 'one', 'cashOut', 50000, 0) \g /dev/null
SELECT test.ok(balance_cents = 110000, 'an early cash-out and then a cash-out both pay')
FROM wallets WHERE user_id = :'player';
SELECT test.move(:'player', 'one', 'earlyCashOut', 60000, 0) \g /dev/null
SELECT test.move(:'player', 'one', 'cashOut', 50000, 0) \g /dev/null
SELECT test.ok(balance_cents = 110000, 'either one sent again pays nothing')
FROM wallets WHERE user_id = :'player';
SELECT test.fails(format('SELECT test.move(%L, ''one'', ''refund'', 100000, 0)', :'player'),
  '23514', 'a refund after a cash-out fails');

SELECT test.new_player(100000) AS early \gset
SELECT test.move(:'early', 'one', 'buyIn', -100000, 0) \g /dev/null
SELECT test.move(:'early', 'one', 'earlyCashOut', 60000, 0) \g /dev/null
SELECT test.fails(format('SELECT test.move(%L, ''one'', ''refund'', 100000, 0)', :'early'),
  '23514', 'a refund after an early cash-out fails');
SELECT test.move(:'early', 'one', 'cashOut', 50000, 0) \g /dev/null
SELECT test.ok(balance_cents = 110000, 'and the cash-out still pays after it')
FROM wallets WHERE user_id = :'early';

SELECT test.move(:'player', 'two', 'buyIn', -110000, 0) \g /dev/null
SELECT test.move(:'player', 'two', 'refund', 110000, 0) \g /dev/null
SELECT test.fails(format('SELECT test.move(%L, ''two'', %L, 110000, 0)', :'player', kind),
  '23514', format('%s after a refund fails', kind))
FROM (VALUES ('earlyCashOut'), ('cashOut')) AS payouts (kind);

SELECT test.move(:'player', 'three', 'buyIn', -110000, 0) \g /dev/null
SELECT test.move(:'player', 'three', 'cashOut', 110000, 0) \g /dev/null
SELECT test.fails(format('SELECT test.move(%L, ''three'', ''earlyCashOut'', 1, 0)', :'player'),
  '23514', 'an early cash-out after the cash-out fails');
SELECT test.ok(balance_cents = 110000, 'none of those paid anything')
FROM wallets WHERE user_id = :'player';

-- EVERY ORDER OF THE FOUR KINDS IN ONE TABLE SESSION
-- Five in a row, so each also comes twice, and after ones that failed.

CREATE FUNCTION pg_temp.ending(kinds text[]) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  player uuid := test.new_player(100000);
  kind text;
BEGIN
  FOREACH kind IN ARRAY kinds LOOP
    BEGIN
      PERFORM test.move(player, 'one', kind, CASE kind
        WHEN 'buyIn' THEN -100000
        WHEN 'earlyCashOut' THEN 60000
        WHEN 'cashOut' THEN 50000
        ELSE coalesce((
          SELECT -balance_change_cents FROM ledger
          WHERE user_id = player AND ledger.kind = 'buyIn'), 0)
      END, 0);
    EXCEPTION WHEN check_violation THEN
      NULL;
    END;
  END LOOP;
  RETURN (
    SELECT concat_ws(', ', string_agg(ledger.kind, ', ' ORDER BY id), balance_cents)
    FROM wallets
    LEFT JOIN ledger ON ledger.user_id = wallets.user_id AND table_code = 'main'
    WHERE wallets.user_id = player GROUP BY balance_cents
  );
END;
$$;
WITH kinds (kind) AS (
  VALUES ('buyIn'), ('earlyCashOut'), ('cashOut'), ('refund')
), endings AS MATERIALIZED (
  SELECT pg_temp.ending(ARRAY[a.kind, b.kind, c.kind, d.kind, e.kind]) AS ending
  FROM kinds AS a, kinds AS b, kinds AS c, kinds AS d, kinds AS e
)
SELECT test.ok(count(*) = 1024 AND count(DISTINCT ending) = 7
    AND bool_and(ending IN (
      '100000',
      'refund, 100000',
      'buyIn, 0',
      'buyIn, refund, 100000',
      'buyIn, cashOut, 50000',
      'buyIn, earlyCashOut, 60000',
      'buyIn, earlyCashOut, cashOut, 110000')),
  format('all %s orders end in one of the 7 ways they may', count(*)))
FROM endings;

-- THE TOP-UP FOR SAVING AN ACCOUNT

\set table_code main
\set seated_table_code main

SELECT test.new_player(40000) AS new_player_id \gset
SELECT test.session(:'new_player_id', 'one') AS new_table_session_id \gset
SELECT test.move(:'new_player_id', 'one', 'buyIn', -40000, 0) \g /dev/null
SELECT test.move(:'new_player_id', 'save-debt', 'grant', 0, 0) \g /dev/null
\o /dev/null
:refund
:refund
\o
SELECT test.ok(balance_cents = 100000,
  'a player who saved at a table is topped up by the refund, once')
FROM wallets WHERE user_id = :'new_player_id';

SELECT test.new_player(40000) AS new_player_id \gset
SELECT test.session(:'new_player_id', 'one') AS new_table_session_id \gset
SELECT test.move(:'new_player_id', 'one', 'buyIn', -40000, 0) \g /dev/null
\o /dev/null
:refund
\o
SELECT test.ok(balance_cents = 40000, 'one who didn''t save gets the refund alone')
FROM wallets WHERE user_id = :'new_player_id';

\set cash_out_cents 30000
SELECT test.new_player(100000) AS seated_player_id \gset
SELECT test.session(:'seated_player_id', 'one') AS seated_table_session_id \gset
SELECT test.move(:'seated_player_id', 'one', 'buyIn', -100000, 0) \g /dev/null
SELECT test.move(:'seated_player_id', 'save-debt', 'grant', 0, 0) \g /dev/null
\o /dev/null
:cash_out
:cash_out
\o
SELECT test.ok(balance_cents = 100000,
  'a player who saved at a table is topped up by the cash-out, once')
FROM wallets WHERE user_id = :'seated_player_id';

SELECT test.new_player(100000) AS seated_player_id \gset
SELECT test.session(:'seated_player_id', 'one') AS seated_table_session_id \gset
SELECT test.move(:'seated_player_id', 'one', 'buyIn', -100000, 0) \g /dev/null
\o /dev/null
:cash_out
\o
SELECT test.ok(balance_cents = 30000, 'one who didn''t save gets the cash-out alone')
FROM wallets WHERE user_id = :'seated_player_id';

SELECT test.new_player(100000) AS seated_player_id \gset
SELECT test.session(:'seated_player_id', 'one') AS seated_table_session_id \gset
SELECT test.move(:'seated_player_id', 'two', 'buyIn', 0, 0) \g /dev/null
SELECT test.move(:'seated_player_id', 'one', 'buyIn', -100000, 0) \g /dev/null
SELECT test.move(:'seated_player_id', 'save-debt', 'grant', 0, 0) \g /dev/null
\o /dev/null
:cash_out
\o
SELECT test.ok(balance_cents = 30000, 'with money at another table, the top-up waits')
FROM wallets WHERE user_id = :'seated_player_id';
SELECT test.session(:'seated_player_id', 'two') AS seated_table_session_id \gset
\set cash_out_cents 170000
\o /dev/null
:cash_out
\o
SELECT test.ok(balance_cents = 200000 AND count(ref) = 1,
  'and is written at 0 for a player with enough')
FROM wallets
LEFT JOIN ledger ON ledger.user_id = wallets.user_id
  AND ref = 'save-top-up' AND balance_change_cents = 0
WHERE wallets.user_id = :'seated_player_id' GROUP BY balance_cents;

-- BUYING IN, AS A FUNCTION

SELECT test.new_player(100000) AS player \gset
SELECT test.ok(buy_in(:'player', 'main', test.session(:'player', 'one')) = 100000,
  'buy_in takes the whole wallet and says how much');
SELECT test.ok(buy_in(:'player', 'main', test.session(:'player', 'one')) = 100000,
  'it says so on a repeat too');
SELECT test.ok(buy_in(:'player', 'roulette', test.session(:'player', 'two')) IS NULL,
  'it says null with a table session open at another table');
SELECT test.ok(balance_cents = 0 AND count(ref) = 1, 'and only the first took anything')
FROM wallets LEFT JOIN ledger ON ledger.user_id = wallets.user_id AND kind = 'buyIn'
WHERE wallets.user_id = :'player' GROUP BY balance_cents;

SELECT refund(:'player', 'main', test.session(:'player', 'one'), 100000) \g /dev/null
SELECT refund(:'player', 'main', test.session(:'player', 'one'), 100000) \g /dev/null
SELECT test.ok(balance_cents = 100000, 'refund gives it back, once')
FROM wallets WHERE user_id = :'player';
SELECT test.ok(buy_in(:'player', 'main', test.session(:'player', 'one')) = 100000,
  'a buy-in sent again after its refund says what it took then');
SELECT test.ok(balance_cents = 100000, 'and takes nothing now')
FROM wallets WHERE user_id = :'player';

SELECT refund(:'player', 'main', test.session(:'player', 'late'), 100000) \g /dev/null
SELECT test.ok(count(*) = 1, 'refund leaves a row with no buy-in to give back')
FROM ledger
WHERE user_id = :'player' AND ref = test.session(:'player', 'late')
  AND balance_change_cents = 0;
SELECT test.ok(buy_in(:'player', 'main', test.session(:'player', 'late')) IS NULL,
  'a buy-in that comes after its refund says null');

SELECT test.new_player(0) AS player \gset
SELECT test.ok(buy_in(:'player', 'main', test.session(:'player', 'one')) = 0,
  'an empty wallet buys in with 0, which isn''t null');
SELECT record_entries(jsonb_build_array(jsonb_build_object('kind', 'earlyCashOut',
  'userId', :'player', 'tableCode', 'main', 'ref', test.session(:'player', 'one'),
  'balanceChangeCents', 500, 'debtChangeCents', 0)), 100000) \g /dev/null
SELECT test.fails(format('SELECT refund(%L, ''main'', %L, 100000)', :'player',
    test.session(:'player', 'one')),
  '23514', 'refund lets the trigger''s error through');

SELECT test.ok(buy_in(uuidv7(), 'main', uuidv7()::text) IS NULL,
  'buy_in says null for a player with no wallet');
SELECT test.fails('SELECT refund(uuidv7(), ''main'', uuidv7()::text, 100000)', '23503',
  'refund fails for one');

-- MARKERS

\set day 2026-12-26
\set next_day 2026-12-27
SELECT test.new_player(99) AS player \gset
SELECT test.ok(moved = ROW(true, 100099, 100000, false, 100000, NULL, NULL)::wallet_movement,
  'take_marker lends to a player under the threshold')
FROM take_marker(:'player', 'one', :'day', 100, 100000) AS moved;
SELECT test.ok(moved = ROW(false, 100099, 100000, false, 100000, NULL, NULL)::wallet_movement,
  'a repeat has the entry and says it wasn''t applied')
FROM take_marker(:'player', 'one', :'day', 100, 100000) AS moved;
SELECT test.ok(moved = ROW(false, 100099, 100000, false, NULL, NULL, NULL)::wallet_movement,
  'a player who isn''t broke gets no entry and no table session')
FROM take_marker(:'player', 'two', :'day', 100, 100000) AS moved;

SELECT test.new_player(100) AS player \gset
SELECT test.ok(NOT applied AND entry_balance_change_cents IS NULL,
  'a player right at the threshold isn''t broke')
FROM take_marker(:'player', 'one', :'day', 100, 100000);

SELECT buy_in(:'player', 'main', test.session(:'player', 'one')) \g /dev/null
SELECT test.ok(moved = ROW(false, 0, 0, false, NULL, 'main',
    test.session(:'player', 'one')::uuid)::wallet_movement,
  'one with money at a table gets no entry, and the table session')
FROM take_marker(:'player', 'one', :'day', 100, 100000) AS moved;

-- The first table session took the wallet. The second opened with nothing.
SELECT test.move(:'player', 'two', 'buyIn', 0, 0) \g /dev/null
SELECT test.ok(table_session_id::text = test.session(:'player', 'one'),
  'of two table sessions it''s the earlier')
FROM take_marker(:'player', 'one', :'day', 100, 100000);
SELECT test.move(:'player', 'one', 'earlyCashOut', 0, 0) \g /dev/null
SELECT test.ok(table_session_id::text = test.session(:'player', 'two'),
  'unless that one has only a hand left in it')
FROM take_marker(:'player', 'one', :'day', 100, 100000);

-- REPAYMENTS

SELECT test.new_player(0) AS player \gset
SELECT take_marker(:'player', 'debt', :'day', 100, 100000) \g /dev/null
SELECT test.ok(moved = ROW(true, 40000, 40000, false, -60000, NULL, NULL)::wallet_movement,
  'repay_debt pays back part of the debt')
FROM repay_debt(:'player', 'one', 60000, :'day') AS moved;
SELECT test.ok(moved = ROW(false, 40000, 40000, false, -60000, NULL, NULL)::wallet_movement,
  'a repeat has the entry and says it wasn''t applied')
FROM repay_debt(:'player', 'one', 60000, :'day') AS moved;
SELECT test.ok(NOT applied AND entry_balance_change_cents = -60000,
  'the same key with another amount has the first one''s entry')
FROM repay_debt(:'player', 'one', 30000, :'day');
SELECT test.ok(moved = ROW(false, 40000, 40000, false, NULL, NULL, NULL)::wallet_movement,
  'more than the debt gets no entry, and the debt to tell by')
FROM repay_debt(:'player', 'two', 40001, :'day') AS moved;
SELECT buy_in(:'player', 'main', test.session(:'player', 'one')) \g /dev/null
SELECT test.ok(moved = ROW(false, 0, 40000, false, NULL, 'main',
    test.session(:'player', 'one')::uuid)::wallet_movement,
  'more than the balance gets no entry, and a debt that covers it')
FROM repay_debt(:'player', 'two', 40000, :'day') AS moved;
SELECT test.fails(format('SELECT repay_debt(%L, ''zero'', 0, %L)', :'player', :'day'),
  '23514', 'a repayment of nothing fails', 'ledger_signs_check');

-- BANKRUPTCIES

SELECT test.new_player(0) AS player \gset
SELECT test.ok(moved = ROW(false, 0, 0, false, NULL, NULL, NULL)::wallet_movement,
  'a player with no debt can''t go bankrupt')
FROM declare_bankruptcy(:'player', :'day', 100, 100000) AS moved;
SELECT take_marker(:'player', 'debt', :'day', 100, 100000) \g /dev/null
SELECT test.ok(moved = ROW(false, 100000, 100000, false, NULL, NULL, NULL)::wallet_movement,
  'one who isn''t broke can''t either')
FROM declare_bankruptcy(:'player', :'day', 100, 100000) AS moved;
SELECT buy_in(:'player', 'main', test.session(:'player', 'one')) \g /dev/null
SELECT test.ok(moved = ROW(false, 0, 100000, false, NULL, 'main',
    test.session(:'player', 'one')::uuid)::wallet_movement,
  'nor one with money at a table')
FROM declare_bankruptcy(:'player', :'day', 100, 100000) AS moved;
SELECT test.move(:'player', 'one', 'cashOut', 0, 0) \g /dev/null
SELECT test.ok(moved = ROW(true, 100000, 0, true, 100000, NULL, NULL)::wallet_movement,
  'one who is broke and in debt loses the debt and gets the starting grant')
FROM declare_bankruptcy(:'player', :'day', 100, 100000) AS moved;
SELECT test.ok(moved = ROW(false, 100000, 0, true, 100000, NULL, NULL)::wallet_movement,
  'a repeat has the entry and no debt')
FROM declare_bankruptcy(:'player', :'day', 100, 100000) AS moved;

SELECT buy_in(:'player', 'main', test.session(:'player', 'two')) \g /dev/null
SELECT test.move(:'player', 'two', 'cashOut', 0, 0) \g /dev/null
SELECT take_marker(:'player', 'again', :'day', 100, 100000) \g /dev/null
SELECT buy_in(:'player', 'main', test.session(:'player', 'three')) \g /dev/null
SELECT test.move(:'player', 'three', 'cashOut', 0, 0) \g /dev/null
SELECT test.ok(moved = ROW(false, 0, 100000, true, 100000, NULL, NULL)::wallet_movement,
  'a second one that day has the first one''s entry, and a debt')
FROM declare_bankruptcy(:'player', :'day', 100, 100000) AS moved;
SELECT test.ok(moved = ROW(true, 100000, 0, true, 100000, NULL, NULL)::wallet_movement,
  'and the next day it goes through')
FROM declare_bankruptcy(:'player', :'next_day', 100, 100000) AS moved;

-- A MOVEMENT FOR A PLAYER WITH NO WALLET

SELECT test.ok(
  NOT EXISTS (SELECT FROM take_marker(uuidv7(), 'one', :'day', 100, 100000))
    AND NOT EXISTS (SELECT FROM repay_debt(uuidv7(), 'one', 100, :'day'))
    AND NOT EXISTS (SELECT FROM declare_bankruptcy(uuidv7(), :'day', 100, 100000)),
  'a marker, a repayment and a bankruptcy give no row without a wallet');

-- WHAT TABLES RECORD

CREATE FUNCTION pg_temp.entry(
  kind text, player uuid, table_code text, ref text, balance_change bigint,
  debt_change bigint DEFAULT 0, table_session text DEFAULT NULL
) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object('kind', kind, 'userId', player,
    'tableCode', table_code, 'ref', ref, 'balanceChangeCents', balance_change,
    'debtChangeCents', debt_change, 'tableSessionId', table_session));
$$;

SELECT test.new_player(100000) AS first \gset
SELECT test.new_player(40000) AS second \gset
SELECT test.session(:'first', 'one') AS first_session,
  test.session(:'second', 'one') AS second_session \gset
SELECT buy_in(:'first', 'main', :'first_session'),
  buy_in(:'second', 'main', :'second_session') \g /dev/null
SELECT test.move(:'second', 'save-debt', 'grant', 0, 0) \g /dev/null
SELECT jsonb_build_array(
  pg_temp.entry('marker', :'first', 'wallet', 'lent', 0, 100000, :'first_session'),
  pg_temp.entry('cashOut', :'second', 'main', :'second_session', 30000),
  pg_temp.entry('earlyCashOut', :'first', 'main', :'first_session', 70000),
  pg_temp.entry('cashOut', :'first', 'main', :'first_session', 50000)
) AS entries \gset
SELECT record_entries(:'entries', 100000) \g /dev/null
SELECT record_entries(:'entries', 100000) \g /dev/null
SELECT test.ok(array_agg(kind ORDER BY id) = ARRAY[
    'marker', 'cashOut', 'grant', 'earlyCashOut', 'cashOut'],
  'record_entries writes each once, in order, with the top-up after its cash-out')
FROM ledger
WHERE user_id IN (:'first', :'second') AND kind <> 'buyIn'
  AND ref NOT IN ('signup', 'save-debt');
SELECT test.ok(balance_cents = 120000 AND debt_cents = 100000,
  'a marker lent at a seat adds only debt, and both payouts pay')
FROM wallets WHERE user_id = :'first';
SELECT test.ok(
  pg_temp.sessions(:'first') = 'main buyIn marker earlyCashOut cashOut closed by cashOut',
  'the marker is in the table session it was lent in, with both payouts');
SELECT test.ok(balance_cents = 100000, 'a player who saved at a table is topped up')
FROM wallets WHERE user_id = :'second';

SELECT buy_in(:'first', 'main', test.session(:'first', 'two')) \g /dev/null
SELECT test.fails(format('SELECT record_entries(%L, 100000)', jsonb_build_array(
    pg_temp.entry('cashOut', :'first', 'main', test.session(:'first', 'two'), 120000),
    pg_temp.entry('cashOut', :'second', 'main', test.session(:'second', 'never'), 1))),
  '23514', 'one bad entry fails them all');
SELECT test.ok(count(*) = 1, 'and the good one isn''t written')
FROM table_sessions WHERE user_id = :'first' AND closed_at IS NULL;
SELECT test.fails(format('SELECT record_entries(%L, 100000)', jsonb_build_array(
    pg_temp.entry('cashOut', uuidv7(), 'main', uuidv7()::text, 1))),
  '23503', 'an entry for a player with no wallet fails');
SELECT test.fails(format('SELECT record_entries(%L, 100000)', jsonb_build_array(
    pg_temp.entry('marker', :'first', 'wallet', 'unseated', 0, 100000))),
  '23514', 'a marker of only debt fails without its table session', 'ledger_signs_check');
SELECT test.fails(format('SELECT record_entries(%L, 100000)', jsonb_build_array(
    pg_temp.entry('marker', :'first', 'wallet', 'nowhere', 0, 100000, uuidv7()::text))),
  '23503', 'and with one that never was', 'ledger_table_session_id_fkey');

-- SAVING AN ACCOUNT

SELECT test.new_player(0) AS player \gset
SELECT take_marker(:'player', 'debt', :'day', 100, 40000) \g /dev/null
SELECT saved_grants(:'player', uuidv7(), 100000) \g /dev/null
SELECT test.ok(balance_cents = 40000 AND debt_cents = 40000,
  'saved_grants gives nothing without the account''s row')
FROM wallets WHERE user_id = :'player';
INSERT INTO "account" ("accountId", "providerId", "userId", "updatedAt")
VALUES (:'player', 'credential', :'player', now())
RETURNING "id" AS account \gset
SELECT saved_grants(:'player', :'account', 100000) \g /dev/null
SELECT saved_grants(:'player', :'account', 100000) \g /dev/null
SELECT test.ok(balance_cents = 100000 AND debt_cents = 0 AND count(ref) = 2,
  'with it, the debt is cleared and the balance topped up, once')
FROM wallets LEFT JOIN ledger ON ledger.user_id = wallets.user_id
  AND ref IN ('save-debt', 'save-top-up')
WHERE wallets.user_id = :'player' GROUP BY balance_cents, debt_cents;

SELECT test.new_player(40000) AS player \gset
SELECT buy_in(:'player', 'main', test.session(:'player', 'one')) \g /dev/null
INSERT INTO "account" ("accountId", "providerId", "userId", "updatedAt")
VALUES (:'player', 'credential', :'player', now())
RETURNING "id" AS account \gset
SELECT saved_grants(:'player', :'account', 100000) \g /dev/null
SELECT test.ok(count(*) = 1 AND min(ref) = 'save-debt',
  'with money at a table, the top-up waits')
FROM ledger WHERE user_id = :'player' AND ref LIKE 'save-%';

-- FINISHING A LINK

-- A player with two sessions, a link to save, two to reset and a guess at their
-- email.
CREATE FUNCTION pg_temp.linked_player(is_guest boolean) RETURNS uuid
LANGUAGE plpgsql AS $$
DECLARE
  player uuid := test.new_player(0);
BEGIN
  UPDATE "user" SET "isAnonymous" = is_guest WHERE "id" = player;
  IF NOT is_guest THEN
    INSERT INTO "account" ("accountId", "providerId", "userId", "password", "updatedAt")
    VALUES (player, 'credential', player, 'old', now());
  END IF;
  INSERT INTO "session" ("token", "userId", "expiresAt", "updatedAt")
  SELECT name || player, player, now() + interval '1 day', now()
  FROM (VALUES ('kept-'), ('other-')) AS sessions (name);
  INSERT INTO "verification" ("identifier", "value", "expiresAt")
  SELECT name || player, purpose || '-link-' || player, now() + interval '1 hour'
  FROM (VALUES ('save-', 'save'), ('reset-', 'reset'), ('second-reset-', 'reset'))
    AS links (name, purpose);
  INSERT INTO password_guesses (email, ip, guessed_at)
  VALUES (player || '@example.com', '192.0.2.1', now());
  RETURN player;
END;
$$;

CREATE FUNCTION pg_temp.finish(purpose text, player uuid, hash text)
RETURNS boolean LANGUAGE sql AS $$
  SELECT finish_link(purpose, player, player || '@example.com',
    purpose || '-' || player, hash, 'kept-' || player, '2026-12-26 12:00Z', 100000);
$$;

-- Everything these functions can change, in one line.
CREATE FUNCTION pg_temp.account_of(player uuid) RETURNS text
LANGUAGE sql AS $$
  SELECT concat_ws(', ',
    CASE WHEN "isAnonymous" THEN 'guest' ELSE 'saved' END,
    CASE WHEN "email" = player || '@example.com' AND "emailVerified"
      THEN 'confirmed' ELSE 'unconfirmed' END,
    'password ' || (
      SELECT string_agg("password", '+') FROM "account" WHERE "userId" = player),
    'sessions ' || (SELECT count(*) FROM "session" WHERE "userId" = player),
    'links ' || (
      SELECT count(*) FROM "verification" WHERE "value" LIKE '%' || player),
    'guesses ' || (
      SELECT count(*) FROM password_guesses WHERE email = player || '@example.com'),
    'balance ' || balance_cents, 'debt ' || debt_cents)
  FROM "user" JOIN wallets ON user_id = "id" WHERE "id" = player;
$$;

SELECT pg_temp.linked_player(true) AS player \gset
SELECT pg_temp.linked_player(true) AS bystander \gset
SELECT take_marker(:'player', 'debt', :'day', 100, 40000) \g /dev/null
SELECT test.ok(pg_temp.finish('save', :'player', 'new'), 'finish_link saves a guest');
SELECT test.ok(
  pg_temp.account_of(:'player') = 'saved, confirmed, password new, sessions 1, '
    'links 2, guesses 0, balance 100000, debt 0',
  'with an email, a password, no debt and a top-up');
SELECT test.ok("token" = 'kept-' || :'player', 'the session left is the one given')
FROM "session" WHERE "userId" = :'player';
SELECT test.ok("accountId" = :'player' AND "providerId" = 'credential'
    AND "account"."updatedAt" = '2026-12-26 12:00Z'
    AND "user"."updatedAt" = '2026-12-26 12:00Z',
  'the account is one with a password, from the time given')
FROM "account" JOIN "user" ON "user"."id" = "userId" WHERE "userId" = :'player';
SELECT test.ok(
  pg_temp.account_of(:'bystander') = 'guest, unconfirmed, sessions 2, links 3, '
    'guesses 1, balance 0, debt 0',
  'nobody else is changed');

SELECT test.ok(NOT pg_temp.finish('save', :'player', 'again'),
  'the link a second time says false');
INSERT INTO "verification" ("identifier", "value", "expiresAt")
VALUES ('save-' || :'player', 'save-link-' || :'player', now());
SELECT test.ok(NOT pg_temp.finish('save', :'player', 'again'),
  'so does another link, for a guest who has been saved');
SELECT test.ok(
  pg_temp.account_of(:'player') = 'saved, confirmed, password new, sessions 1, '
    'links 3, guesses 0, balance 100000, debt 0',
  'and neither changes anything');

SELECT pg_temp.linked_player(false) AS player \gset
SELECT take_marker(:'player', 'debt', :'day', 100, 40000) \g /dev/null
SELECT test.ok(pg_temp.finish('reset', :'player', 'new'), 'finish_link resets a password');
SELECT test.ok(
  pg_temp.account_of(:'player') = 'saved, confirmed, password new, sessions 1, '
    'links 1, guesses 0, balance 40000, debt 40000',
  'which ends both reset links and pays nothing');
SELECT test.ok(NOT pg_temp.finish('reset', :'player', 'again'),
  'the link a second time says false');
SELECT test.ok(
  pg_temp.account_of(:'player') = 'saved, confirmed, password new, sessions 1, '
    'links 1, guesses 0, balance 40000, debt 40000',
  'and changes nothing');

SELECT pg_temp.linked_player(true) AS player \gset
SELECT test.ok(NOT pg_temp.finish('reset', :'player', 'new'),
  'a guest has no password to reset');
SELECT "email" AS taken FROM "user" WHERE "id" = :'bystander' \gset
SELECT test.fails(format('SELECT finish_link(''save'', %L, %L, %L, ''new'', %L, now(),
    100000)', :'player', :'taken', 'save-' || :'player', 'kept-' || :'player'),
  '23505', 'an email that another account has fails', 'user_email_key');
SELECT test.ok(
  pg_temp.account_of(:'player') = 'guest, unconfirmed, sessions 2, links 3, '
    'guesses 1, balance 0, debt 0',
  'and leaves the guest as they were');

-- CHANGING A PASSWORD

SELECT pg_temp.linked_player(false) AS player \gset
SELECT test.ok(NOT replace_password(:'player', 'wrong', 'new', 'kept-' || :'player',
    'reset-link-' || :'player', now()),
  'replace_password says false when the old hash isn''t the one stored');
SELECT test.ok(
  pg_temp.account_of(:'player') = 'saved, unconfirmed, password old, sessions 2, '
    'links 3, guesses 1, balance 0, debt 0',
  'and changes nothing');
SELECT test.ok(replace_password(:'player', 'old', 'new', 'kept-' || :'player',
    'reset-link-' || :'player', '2026-12-26 12:00Z'),
  'with the right one it says true');
SELECT test.ok(
  pg_temp.account_of(:'player') = 'saved, unconfirmed, password new, sessions 1, '
    'links 1, guesses 1, balance 0, debt 0',
  'and changes the password, and ends a session and both reset links');
SELECT test.ok("token" = 'kept-' || :'player', 'the session left is the one given')
FROM "session" WHERE "userId" = :'player';
SELECT test.ok("updatedAt" = '2026-12-26 12:00Z', 'the account has the time given')
FROM "account" WHERE "userId" = :'player';

-- KEEPING A SESSION

SELECT pg_temp.linked_player(false) AS player \gset
SELECT test.ok(keep_session('other-' || :'player', 'old'),
  'keep_session keeps a session made with the password stored');
SELECT test.ok(NOT keep_session('other-' || :'player', 'older'),
  'it says false for one made with another');
SELECT test.ok(count(*) = 1 AND min("token") = 'kept-' || :'player',
  'and ends that one alone')
FROM "session" WHERE "userId" = :'player';
SELECT test.ok(NOT keep_session('other-' || :'player', 'old'),
  'it says false for a session that''s gone');

-- THE LIMITS ON GUESSES

DELETE FROM password_guesses;
CREATE FUNCTION pg_temp.guess(email text, ip text, seconds integer DEFAULT 0)
RETURNS boolean LANGUAGE sql AS $$
  SELECT reserve_guess(email, ip,
    '2026-12-26 12:00Z'::timestamptz + make_interval(secs => seconds), 900, 2, 3, 4);
$$;

SELECT test.ok(pg_temp.guess('a', '1') AND pg_temp.guess('a', '1')
    AND NOT pg_temp.guess('a', '1'),
  'reserve_guess refuses one past the limit for an email and an IP');
SELECT test.ok(pg_temp.guess('a', '2') AND NOT pg_temp.guess('a', '3'),
  'and one past the email''s, from any IP');
SELECT test.ok(pg_temp.guess('b', '1') AND pg_temp.guess('c', '1')
    AND NOT pg_temp.guess('d', '1'),
  'and one past the IP''s, at any email');
SELECT test.ok(count(*) = 5, 'a guess that''s refused isn''t counted')
FROM password_guesses;
SELECT test.ok(NOT pg_temp.guess('a', '1', 899), 'a guess counts until the window ends');
SELECT test.ok(pg_temp.guess('a', '1', 900), 'and then it doesn''t');
SELECT test.ok(count(*) = 1, 'since the old ones are cleared') FROM password_guesses;

-- THE LIMITS ON EMAILS

DELETE FROM email_sends;
CREATE FUNCTION pg_temp.send(inbox text, ip text, seconds integer DEFAULT 0)
RETURNS text LANGUAGE sql AS $$
  SELECT reserve_email(inbox, ip,
    '2026-12-26 12:00Z'::timestamptz + make_interval(secs => seconds), 1, 2, 3, 5);
$$;

SELECT test.ok(pg_temp.send('a', '1') = 'reserved'
    AND pg_temp.send('a', '2', 3599) = 'tooManyEmails',
  'reserve_email refuses one past the inbox''s limit for an hour');
SELECT test.ok(pg_temp.send('a', '1', 3600) = 'reserved', 'until the hour is over');
SELECT test.ok(pg_temp.send('a', '2', 7200) = 'tooManyEmails',
  'and one past the inbox''s limit for a day');
SELECT test.ok(pg_temp.send('b', '1', 7200) = 'reserved'
    AND pg_temp.send('c', '1', 7200) = 'tooManyEmails',
  'and one past the IP''s, to any inbox');
SELECT test.ok(count(*) = 3, 'an email that''s refused isn''t counted') FROM email_sends;
SELECT test.ok(pg_temp.send('c', '2', 7200) = 'reserved'
    AND pg_temp.send('d', '2', 7200) = 'reserved'
    AND pg_temp.send('e', '3', 7200) = 'dailyCapReached',
  'one past everyone''s limit gets an answer of its own');
SELECT test.ok(pg_temp.send('a', '1', 7200) = 'dailyCapReached',
  'even when the inbox and the IP are past theirs');
SELECT test.ok(pg_temp.send('e', '3', 86399) = 'dailyCapReached'
    AND pg_temp.send('e', '3', 86400) = 'reserved',
  'until the oldest email is a day old');
SELECT test.ok(count(*) = 5, 'when it''s cleared') FROM email_sends;

-- WHAT ISN'T ALLOWED FAILS WHOLE

SELECT test.new_player(1000) AS player \gset
SELECT test.move(:'player', 'debt', 'marker', 5000, 5000) \g /dev/null

SELECT test.fails(
  format('SELECT test.move(%L, ''x'', ''buyIn'', -6001, 0)', :'player'),
  '23514', 'an overdraft fails');
SELECT test.fails(
  format('SELECT test.move(%L, ''x'', ''repayment'', -5001, -5001)', :'player'),
  '23514', 'paying back more than the debt fails');
SELECT test.fails('SELECT test.move(uuidv7(), ''x'', ''grant'', 1, 0)',
  '23503', 'money for a player who doesn''t exist fails');

-- The payouts are from a seat the second player has, or the trigger would refuse
-- them before the constraint.
SELECT test.new_player(100) AS seated \gset
SELECT test.move(:'seated', 'x', 'buyIn', -100, 0) \g /dev/null
SELECT test.fails(
  format('SELECT test.move(%L, ''x'', %L, %s, %s, %L)', player, kind,
    balance_change, debt_change, table_session),
  '23514', format('a %s of %s, with %s of debt%s, fails', kind, balance_change,
    debt_change, CASE WHEN table_session IS NULL THEN '' ELSE ' and a table session' END),
  broken)
FROM (VALUES
  (:'player', 'grant', -1, 0, NULL, 'ledger_signs_check'),
  (:'player', 'grant', 0, 1, NULL, 'ledger_signs_check'),
  (:'player', 'adjustment', 0, 0, NULL, 'ledger_signs_check'),
  (:'player', 'adjustment', 100, 100, NULL, 'ledger_signs_check'),
  (:'player', 'marker', 100, 0, NULL, 'ledger_signs_check'),
  (:'player', 'marker', 0, 100, NULL, 'ledger_signs_check'),
  (:'player', 'marker', -100, 100, NULL, 'ledger_signs_check'),
  (:'player', 'marker', 100, 100, uuidv7(), 'ledger_signs_check'),
  (:'player', 'repayment', 100, -100, NULL, 'ledger_signs_check'),
  (:'player', 'repayment', -100, 0, NULL, 'ledger_signs_check'),
  (:'player', 'repayment', 0, 0, NULL, 'ledger_signs_check'),
  (:'player', 'bankruptcy', 0, -100, NULL, 'ledger_signs_check'),
  (:'player', 'bankruptcy', 100, 0, NULL, 'ledger_signs_check'),
  (:'player', 'buyIn', 100, 0, NULL, 'ledger_signs_check'),
  (:'player', 'buyIn', -100, -100, NULL, 'ledger_signs_check'),
  (:'player', 'tip', 100, 0, NULL, 'ledger_kind_check'),
  (:'seated', 'refund', 100, 100, NULL, 'ledger_signs_check'),
  (:'seated', 'earlyCashOut', 100, 100, NULL, 'ledger_signs_check'),
  (:'seated', 'cashOut', 100, 100, NULL, 'ledger_signs_check'),
  (:'player', 'grant', 100, 0, uuidv7(), 'ledger_table_session_id_check'),
  (:'player', 'repayment', -100, -100, uuidv7(), 'ledger_table_session_id_check'),
  (:'player', 'bankruptcy', 100, -100, uuidv7(), 'ledger_table_session_id_check')
) AS wrong (player, kind, balance_change, debt_change, table_session, broken);

INSERT INTO "user" ("name", "email", "emailVerified")
VALUES ('Guest 0001', gen_random_uuid() || '@example.com', false)
RETURNING "id" AS walletless \gset
SELECT test.fails(format('SELECT test.move(%L, ''x'', %L, 0, 0)', :'walletless', kind),
  '23503', format('a %s for a player with no wallet fails', kind))
FROM (VALUES ('cashOut'), ('refund')) AS payouts (kind);

SELECT test.fails(
  format('INSERT INTO ledger (user_id, table_code, ref, kind,
    balance_change_cents, debt_change_cents) VALUES (%L, %L, uuidv7(), %L, 0, 0)',
    :'player', table_code, kind),
  '23514', format('a %s with the table code %s fails', kind, table_code),
  'ledger_table_code_check')
FROM (VALUES ('wallet', 'buyIn'), ('main', 'grant')) AS wrong (table_code, kind);

SELECT test.ok(balance_cents = 0 AND debt_cents = 0 AND count(id) = 1,
  'none of those paid the seated player or closed their table session')
FROM wallets
LEFT JOIN table_sessions
  ON table_sessions.user_id = wallets.user_id AND closed_at IS NULL
WHERE wallets.user_id = :'seated' GROUP BY balance_cents, debt_cents;
SELECT test.ok(balance_cents = 6000 AND debt_cents = 5000,
  'none of those changed the wallet')
FROM wallets WHERE user_id = :'player';
SELECT test.ok(count(*) = 2, 'none of those left a row')
FROM ledger WHERE user_id = :'player';
SELECT test.ok(count(*) = 0, 'none of those opened a table session')
FROM table_sessions WHERE user_id = :'player';

-- THE STORED TOTALS

SELECT test.new_player(100000) AS player \gset
SELECT test.move(:'player', 'one', 'buyIn', -100000, 0) \g /dev/null
SELECT test.move(:'player', 'seat', 'marker', 0, 100000,
  test.session(:'player', 'one')) \g /dev/null
SELECT test.move(:'player', 'one', 'cashOut', 130000, 0) \g /dev/null
SELECT test.move(:'player', 'pay', 'repayment', -40000, -40000) \g /dev/null
INSERT INTO ledger (user_id, table_code, ref, kind, balance_change_cents,
  debt_change_cents)
VALUES (:'player', 'wallet', 'first', 'repayment', -10000, -10000),
  (:'player', 'wallet', 'second', 'repayment', -20000, -20000),
  (:'player', 'wallet', 'second', 'repayment', -20000, -20000);

WITH running AS (
  SELECT balance_after_cents, debt_after_cents,
    sum(balance_change_cents) OVER (ORDER BY id) AS balance_sum,
    sum(debt_change_cents) OVER (ORDER BY id) AS debt_sum
  FROM ledger WHERE user_id = :'player'
)
SELECT test.ok(
  count(*) = 7
    AND bool_and(balance_after_cents = balance_sum AND debt_after_cents = debt_sum),
  'every row stores the running balance and debt, several in one insert too')
FROM running;
SELECT test.ok(
  balance_cents = 60000 AND debt_cents = 30000
    AND (balance_cents, debt_cents) = (
      SELECT balance_after_cents, debt_after_cents FROM ledger
      WHERE user_id = :'player' ORDER BY id DESC LIMIT 1),
  'the last row has what the wallet has')
FROM wallets WHERE user_id = :'player';

-- ROUNDS

SELECT test.new_player(100000) AS player \gset
SELECT test.move(:'player', 'round', 'buyIn', -100000, 0) \g /dev/null
SELECT uuidv7() AS instance \gset

SELECT test.ok(test.save_round(:'instance', 10, :'player'), 'a round is saved');
SELECT test.ok(NOT test.save_round(:'instance', 10, :'player'),
  'the same round again says it was already there');
SELECT test.ok(
  count(*) = 1 AND count(round_players.*) = 1 AND count(blackjack_hands.*) = 1
    AND count(round_details.*) = 1,
  'it''s stored once, with its player, its hand and its details')
FROM rounds
JOIN tables ON tables.id = rounds.table_id
LEFT JOIN round_players ON round_players.round_id = rounds.id
LEFT JOIN blackjack_hands ON blackjack_hands.round_id = rounds.id
LEFT JOIN round_details ON round_details.round_id = rounds.id
WHERE tables.instance_id = :'instance';

SELECT test.save_round(:'instance', 20, :'player',
  '{"deckCount": 6, "surrender": "late", "sideBets": false}') \g /dev/null
SELECT test.ok(count(*) = 1 AND NOT bool_or(rules ? 'sideBets'),
  'a rule a table gains later leaves its row as it was')
FROM tables WHERE instance_id = :'instance';

SELECT uuidv7() AS instance \gset
SELECT test.fails(
  format('SELECT test.save_round(%L, 10, %L, ''{"deckCount": 1}'', ''draw'')',
    :'instance', :'player'),
  '23514', 'a round with a result no hand has is refused');
SELECT test.ok(count(*) = 0, 'it leaves no table behind')
FROM tables WHERE instance_id = :'instance';

SELECT save_round(:'instance', 'roulette', 'roulette', '{"minBetCents": 100}',
  5, now(), '17', NULL, NULL,
  jsonb_build_array(
    jsonb_build_object('seat', 1, 'userId', :'player',
      'tableSessionId', test.session(:'player', 'round'),
      'wageredCents', 100, 'netCents', 3500),
    jsonb_build_object('seat', 2, 'userId', :'player',
      'tableSessionId', test.session(:'player', 'round'),
      'wageredCents', 100, 'netCents', -100)),
  '[]', '{"pocket": "17"}') AS saved \gset
SELECT test.ok(:'saved' AND count(*) = 2
    AND bool_and(table_session_id::text = test.session(:'player', 'round')),
  'a roulette round is saved with no hands, and one player can have two seats')
FROM round_players
JOIN rounds ON rounds.id = round_id
JOIN tables ON tables.id = table_id
WHERE instance_id = :'instance';

SELECT uuidv7() AS instance \gset
SELECT jsonb_build_array(jsonb_build_object('seat', 1, 'userId', :'player',
  'tableSessionId', test.session(:'player', 'round'), 'wageredCents', 100,
  'netCents', 100)) AS players \gset
SELECT '[{"seat": 1, "hand": 0, "betCents": 100, "netCents": 100, "result": "win", "isDoubled": false, "isNatural": false, "moves": "S", "basicMoves": "S"}]' AS hands \gset
CREATE FUNCTION pg_temp.save(
  instance uuid, seq bigint, game text, cards_left integer, hi_lo integer,
  players jsonb, hands jsonb
) RETURNS boolean LANGUAGE sql AS $$
  SELECT save_round(instance, 'main', game, '{}', seq, now(), '17',
    cards_left::smallint, hi_lo::smallint, players, hands, '{}');
$$;
SELECT test.fails(format('SELECT pg_temp.save(%L, 1, %L, %L, %L, %L, %L)', :'instance',
    game, cards_left, hi_lo, players, hands), '23514', what || ' is refused')
FROM (VALUES
  ('a blackjack round with no players', 'blackjack', 312, 0, '[]', :'hands'),
  ('a roulette round with no players', 'roulette', NULL, NULL, '[]', '[]'),
  ('a round with null for its players', 'roulette', NULL, NULL, NULL, '[]'),
  ('a blackjack round with no hands', 'blackjack', 312, 0, :'players', '[]'),
  ('a blackjack round with no count', 'blackjack', 312, NULL, :'players', :'hands'),
  ('a blackjack round without the cards left', 'blackjack', NULL, 0, :'players', :'hands'),
  ('a blackjack round with hands alone', 'blackjack', NULL, NULL, :'players', :'hands'),
  ('a blackjack round with none of the three', 'blackjack', NULL, NULL, :'players', '[]'),
  ('a roulette round with all three', 'roulette', 312, 0, :'players', :'hands'),
  ('a roulette round with hands', 'roulette', NULL, NULL, :'players', :'hands'),
  ('a roulette round with a count', 'roulette', NULL, 0, :'players', '[]'),
  ('a roulette round with cards left', 'roulette', 312, NULL, :'players', '[]')
) AS incomplete (what, game, cards_left, hi_lo, players, hands);
SELECT test.fails(
  format('SELECT save_round(%L, ''main'', ''blackjack'', ''{}'', 30, now(), %L,
    312::smallint, 0::smallint, %L, %L, ''{}'')', :'instance', outcome,
    :'players', :'hands'),
  code, format('an outcome of %s is refused', what))
FROM (VALUES (NULL, '23502', 'nothing'), ('', '23514', 'no letters'),
  (repeat('9', 21), '23514', '21 letters')) AS wrong (outcome, code, what);
SELECT test.fails(format('SELECT pg_temp.save(%L, 1, ''blackjack'', 312, 0, %L, %L)',
    :'instance', jsonb_set(:'players', '{0,tableSessionId}', session_id), :'hands'),
  code, format('a round %s is refused', what), broken)
FROM (VALUES
  (to_jsonb(uuidv7()), '23503', 'in a table session that never was',
    'round_players_table_session_id_fkey'),
  ('null', '55000', 'with no table session', NULL)
) AS wrong (session_id, code, what, broken);
SELECT test.ok(count(*) = 0, 'none of those left a table or a round')
FROM tables WHERE instance_id = :'instance';
SELECT test.ok(pg_temp.save(:'instance', 1, 'blackjack', 312, 0, :'players', :'hands')
    AND NOT pg_temp.save(:'instance', 1, 'blackjack', 312, 0, '[]', '[]'),
  'a round that''s saved still says so, whatever comes with it again');
SELECT pg_temp.save(:'instance', 3, 'blackjack', 312, 0, :'players',
  '[{"seat": 1, "hand": 0, "betCents": 100, "netCents": 100, "result": "win", "isDoubled": false, "isNatural": false, "moves": "S", "bestMoves": "H"}]') \g /dev/null
SELECT test.ok(count(*) = 1 AND bool_and(basic_moves = 'H'),
  'a round sent with the old key bestMoves saves it in basic_moves')
FROM blackjack_hands
JOIN rounds ON rounds.id = round_id
JOIN tables ON tables.id = table_id
WHERE instance_id = :'instance' AND seq = 3;

SELECT test.fails(format('SELECT pg_temp.save(%L, 2, %L, NULL, NULL, %L, ''[]'')',
    :'instance', game, :'players'), '23514',
  format('a round with no hands at a stored blackjack table, sent as %s, is refused',
    coalesce(game, 'null')))
FROM (VALUES ('roulette'), (NULL)) AS wrong (game);

SELECT :'players'::jsonb || jsonb_build_array(jsonb_build_object('seat', 2,
  'userId', :'player', 'tableSessionId', test.session(:'player', 'round'),
  'wageredCents', 100, 'netCents', 100)) AS two_players \gset
SELECT test.fails(format('SELECT pg_temp.save(%L, 2, ''blackjack'', 312, 0, %L, %L)',
    :'instance', :'two_players', :'hands'), '23514',
  'a blackjack round with a seat that has no hand is refused');

-- ROUNDS WITHOUT THEIR DETAILS

SELECT test.new_player(1000) AS stripped_player \gset
SELECT test.move(:'stripped_player', 'round', 'buyIn', -1000, 0) \g /dev/null
SELECT jsonb_build_array(jsonb_build_object('seat', 1, 'userId', :'stripped_player',
  'tableSessionId', test.session(:'stripped_player', 'round'), 'wageredCents', 300,
  'netCents', -200)) AS stripped_players \gset
CREATE FUNCTION pg_temp.save_stripped(
  instance uuid, game text, cards_left integer, hi_lo integer, players jsonb,
  hands jsonb DEFAULT '[]'
) RETURNS boolean LANGUAGE sql AS $$
  SELECT save_round(instance, 'main', game, '{}', 1, now(), '17',
    cards_left::smallint, hi_lo::smallint, players, hands, NULL);
$$;
SELECT uuidv7() AS blackjack, uuidv7() AS roulette, uuidv7() AS refused \gset
SELECT test.ok(
  pg_temp.save_stripped(:'blackjack', 'blackjack', 312, 0, :'stripped_players')
    AND pg_temp.save_stripped(:'roulette', 'roulette', NULL, NULL, :'stripped_players'),
  'a round with no summary is saved in either game');
SELECT test.ok(count(*) = 2 AND NOT bool_or(has_details)
    AND bool_and(wagered_cents = 300 AND round_players.net_cents = -200)
    AND count(blackjack_hands.*) = 0 AND count(round_details.*) = 0,
  'it keeps what its player bet and lost, with no hands or details')
FROM rounds
JOIN tables ON tables.id = table_id
JOIN round_players ON round_players.round_id = rounds.id
LEFT JOIN blackjack_hands ON blackjack_hands.round_id = rounds.id
LEFT JOIN round_details ON round_details.round_id = rounds.id
WHERE instance_id IN (:'blackjack', :'roulette');
SELECT test.ok(
  NOT pg_temp.save_stripped(:'blackjack', 'blackjack', 312, 0, :'stripped_players'),
  'sent again, it says it was already there');
SELECT test.fails(format('SELECT pg_temp.save_stripped(%L, %L, %L, %L, %L, %L)',
    :'refused', game, cards_left, hi_lo, players, hands), '23514',
  what || ' is refused')
FROM (VALUES
  ('a blackjack round with hands and no summary', 'blackjack', 312, 0, :'stripped_players', :'hands'),
  ('a blackjack round with no summary and no count', 'blackjack', 312, NULL, :'stripped_players', '[]'),
  ('a roulette round with no summary and a shoe', 'roulette', 312, 0, :'stripped_players', '[]'),
  ('a round with no summary and no players', 'roulette', NULL, NULL, '[]', '[]')
) AS wrong (what, game, cards_left, hi_lo, players, hands);

-- A PAGE OF ROUNDS
-- The oldest round has two seats of one player's, and 49 newer ones have one.

SELECT test.new_player(0) AS player_id \gset
SELECT test.move(:'player_id', 'round', 'buyIn', 0, 0) \g /dev/null
SELECT uuidv7() AS instance \gset
SELECT pg_temp.save(:'instance', seq, 'roulette', NULL, NULL,
  jsonb_path_query_array(
    replace(replace(:'two_players', :'player', :'player_id'),
      test.session(:'player', 'round'),
      test.session(:'player_id', 'round'))::jsonb,
    CASE WHEN seq = 0 THEN '$[*]' ELSE '$[0]' END::jsonpath), '[]')
FROM generate_series(0, 49) AS seq \g /dev/null
\set before_ended_at infinity
\set before_round_id 0
\set before_seat 0
CREATE TEMP TABLE pages AS :player_rounds
SELECT test.ok(count(*) = 50 AND count(DISTINCT round_id) = 50,
  'a page of 50 can end between a player''s two seats in a round')
FROM pages;
SELECT ended_at AS before_ended_at, round_id AS before_round_id,
  seat AS before_seat
FROM pages ORDER BY ended_at, round_id, seat LIMIT 1 \gset
INSERT INTO pages :player_rounds
SELECT test.ok(count(*) = 51 AND count(DISTINCT (round_id, seat)) = 51,
  'and the next page starts with the other')
FROM pages;

SELECT test.fails(format('UPDATE %I SET %I = NULL', name, changed), '42501',
  format('%s can''t be updated', name))
FROM (VALUES ('tables', 'code'), ('rounds', 'seq'),
  ('round_players', 'net_cents'), ('blackjack_hands', 'moves'),
  ('round_details', 'summary')) AS history (name, changed);
SELECT test.fails(format('DELETE FROM %I', name), '42501',
  format('%s can''t be deleted from', name))
FROM (VALUES ('tables'), ('rounds'), ('round_players'),
  ('blackjack_hands'), ('round_details')) AS history (name);

-- NET WORTH AND STATS
-- Every check of a player's rows also checks them against the same rows worked
-- out from the ledger and round_players alone.

SELECT format('CREATE FUNCTION pg_temp.%I(player uuid) RETURNS SETOF %I
    LANGUAGE sql AS %L', name || '_from_history', name,
  replace(query, ':''player_id''', 'player'))
FROM (VALUES ('player_stats', :'stats_from_history'),
  ('game_stats', :'game_stats_from_history')) AS checks (name, query) \gexec

-- games is such as 'roulette 2 rounds, 300 bet, 100 net, 1-1-0, best 200', with
-- wins, losses and pushes.
CREATE FUNCTION pg_temp.has_stats(
  player uuid, worth bigint, peak bigint, games text, what text
) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  got player_stats := (
    SELECT player_stats FROM player_stats WHERE user_id = player);
  got_games text := (
    SELECT string_agg(format('%s %s rounds, %s bet, %s net, %s-%s-%s, best %s',
      game, rounds, wagered_cents, net_cents, wins, losses, pushes,
      biggest_win_cents), '; ' ORDER BY game)
    FROM game_stats WHERE user_id = player);
  history player_stats := pg_temp.player_stats_from_history(player);
BEGIN
  IF (got.net_worth_cents, got.peak_net_worth_cents, got_games)
    IS DISTINCT FROM (worth, peak, games)
  THEN
    RAISE EXCEPTION 'FAILED - % (got %, %)', what, got, got_games;
  END IF;
  IF got IS DISTINCT FROM history THEN
    RAISE EXCEPTION 'FAILED - % (got %, and % from history)', what, got, history;
  END IF;
  IF EXISTS (
    (SELECT * FROM game_stats WHERE user_id = player
      EXCEPT SELECT * FROM pg_temp.game_stats_from_history(player))
    UNION ALL
    (SELECT * FROM pg_temp.game_stats_from_history(player)
      EXCEPT SELECT * FROM game_stats WHERE user_id = player)
  ) THEN
    RAISE EXCEPTION 'FAILED - % (game_stats isn''t what history has)', what;
  END IF;
  RETURN 'ok - ' || what;
END;
$$;

-- A round at a table of its own, with a seat for each net.
CREATE FUNCTION pg_temp.play(
  player uuid, table_session text, nets bigint[],
  ended_at timestamptz DEFAULT clock_timestamp(), instance uuid DEFAULT uuidv7()
) RETURNS boolean LANGUAGE sql AS $$
  SELECT save_round(instance, 'main', 'roulette', '{}', 1, ended_at, '17', NULL,
    NULL, (
      SELECT jsonb_agg(jsonb_build_object('seat', seat, 'userId', player,
        'tableSessionId', test.session(player, table_session),
        'wageredCents', greatest(100, -net), 'netCents', net))
      FROM unnest(nets) WITH ORDINALITY AS seats (net, seat)
    ), '[]', '{}');
$$;

SELECT pg_temp.has_stats(:'stripped_player', 600, 1000,
  'blackjack 1 rounds, 300 bet, -200 net, 0-1-0, best 0; '
    'roulette 1 rounds, 300 bet, -200 net, 0-1-0, best 0',
  'rounds saved without their details count all the same');

SELECT test.new_player(1000) AS player \gset
SELECT pg_temp.has_stats(:'player', 1000, 1000, NULL,
  'a new player is worth their first grant, with no games');
SELECT test.move(:'player', 'one', 'buyIn', -1000, 0) \g /dev/null
SELECT pg_temp.has_stats(:'player', 1000, 1000, NULL, 'a buy-in changes nothing');
SELECT pg_temp.play(:'player', 'one', '{500}') \g /dev/null
SELECT pg_temp.has_stats(:'player', 1500, 1500,
  'roulette 1 rounds, 100 bet, 500 net, 1-0-0, best 500',
  'a win at a seat raises net worth and the peak');
SELECT pg_temp.play(:'player', 'one', '{-700}') \g /dev/null
SELECT pg_temp.play(:'player', 'one', '{0}') \g /dev/null
SELECT pg_temp.has_stats(:'player', 800, 1500,
  'roulette 3 rounds, 900 bet, -200 net, 1-1-1, best 500',
  'a loss lowers net worth alone, and a push changes neither');
SELECT test.move(:'player', 'one', 'cashOut', 800, 0) \g /dev/null
SELECT pg_temp.has_stats(:'player', 800, 1500,
  'roulette 3 rounds, 900 bet, -200 net, 1-1-1, best 500',
  'a cash-out leaves it where the rounds had it');

SELECT test.new_player(1000) AS player \gset
SELECT test.move(:'player', 'round', 'buyIn', -1000, 0) \g /dev/null
SELECT pg_temp.play(:'player', 'round', '{300,-100}') \g /dev/null
SELECT test.save_round(uuidv7(), 1, :'player') \g /dev/null
SELECT pg_temp.has_stats(:'player', 2200, 2200,
  'blackjack 1 rounds, 1000 bet, 1000 net, 1-0-0, best 1000; '
    'roulette 1 rounds, 200 bet, 200 net, 1-1-0, best 300',
  'two seats in a round are one round, and each game has its own row');
SELECT uuidv7() AS instance \gset
SELECT pg_temp.play(:'player', 'round', '{50}', now(), :'instance') \g /dev/null
SELECT pg_temp.play(:'player', 'round', '{50}', now(), :'instance') \g /dev/null
SELECT pg_temp.has_stats(:'player', 2250, 2250,
  'blackjack 1 rounds, 1000 bet, 1000 net, 1-0-0, best 1000; '
    'roulette 2 rounds, 300 bet, 250 net, 2-1-0, best 300',
  'a round sent twice counts once');

-- Markers, a repayment and a bankruptcy.
SELECT test.new_player(1000) AS player \gset
SELECT test.move(:'player', 'one', 'buyIn', -1000, 0) \g /dev/null
SELECT pg_temp.play(:'player', 'one', '{-1000}') \g /dev/null
SELECT test.move(:'player', 'seat', 'marker', 0, 5000,
  test.session(:'player', 'one')) \g /dev/null
SELECT pg_temp.has_stats(:'player', 0, 1000,
  'roulette 1 rounds, 1000 bet, -1000 net, 0-1-0, best 0',
  'a marker at a seat leaves net worth where it was');
SELECT pg_temp.play(:'player', 'one', '{-4950}') \g /dev/null
SELECT pg_temp.has_stats(:'player', -4950, 1000,
  'roulette 2 rounds, 5950 bet, -5950 net, 0-2-0, best 0',
  '  and losing it takes net worth under 0');
SELECT test.move(:'player', 'one', 'cashOut', 50, 0) \g /dev/null
SELECT take_marker(:'player', 'wallet', :'day', 100, 100000) \g /dev/null
SELECT pg_temp.has_stats(:'player', -4950, 1000,
  'roulette 2 rounds, 5950 bet, -5950 net, 0-2-0, best 0',
  'a marker to the wallet leaves it too');
SELECT repay_debt(:'player', 'pay', 100000, :'day') \g /dev/null
SELECT pg_temp.has_stats(:'player', -4950, 1000,
  'roulette 2 rounds, 5950 bet, -5950 net, 0-2-0, best 0',
  'and so does a repayment');
SELECT declare_bankruptcy(:'player', :'day', 100, 700) \g /dev/null
SELECT pg_temp.has_stats(:'player', 750, 1000,
  'roulette 2 rounds, 5950 bet, -5950 net, 0-2-0, best 0',
  'a bankruptcy makes it the fresh credits and what was left, and the rest stays');

-- An account saved at a table, which clears a debt of 1000.
CREATE FUNCTION pg_temp.seated_in_debt() RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
  player uuid := test.new_player(0);
BEGIN
  PERFORM test.move(player, 'debt', 'marker', 1000, 1000);
  PERFORM test.move(player, 'one', 'buyIn', -1000, 0);
  RETURN player;
END;
$$;
CREATE FUNCTION pg_temp.cash_out(player uuid, cents bigint, saved_cents bigint)
RETURNS void LANGUAGE sql AS $$
  SELECT record_entries(jsonb_build_array(pg_temp.entry('cashOut', player,
    'main', test.session(player, 'one'), cents)), saved_cents);
$$;

SELECT pg_temp.seated_in_debt() AS player \gset
SELECT pg_temp.play(:'player', 'one', '{200}') \g /dev/null
SELECT test.move(:'player', 'save-debt', 'grant', 0, -1000) \g /dev/null
SELECT pg_temp.has_stats(:'player', 1200, 200,
  'roulette 1 rounds, 100 bet, 200 net, 1-0-0, best 200',
  'a debt cleared at a table raises net worth at once');
SELECT pg_temp.play(:'player', 'one', '{-100}') \g /dev/null
SELECT pg_temp.has_stats(:'player', 1100, 1100,
  'roulette 2 rounds, 200 bet, 100 net, 1-1-0, best 200',
  '  and the peak with the next round');
SELECT pg_temp.cash_out(:'player', 1100, 5000) \g /dev/null
SELECT pg_temp.has_stats(:'player', 5000, 5000,
  'roulette 2 rounds, 200 bet, 100 net, 1-1-0, best 200',
  '  and the top-up after the cash-out raises both');

-- Hands left in the round. The first is lost, and saved after its cash-out. The
-- second wins, and is saved before.
SELECT test.new_player(1000) AS player \gset
SELECT test.move(:'player', 'one', 'buyIn', -1000, 0) \g /dev/null
SELECT test.move(:'player', 'one', 'earlyCashOut', 900, 0) \g /dev/null
SELECT pg_temp.has_stats(:'player', 1000, 1000, NULL,
  'a bet left in the round still counts');
SELECT test.move(:'player', 'one', 'cashOut', 0, 0) \g /dev/null
SELECT pg_temp.play(:'player', 'one', '{-100}') \g /dev/null
SELECT pg_temp.has_stats(:'player', 900, 1000,
  'roulette 1 rounds, 100 bet, -100 net, 0-1-0, best 0',
  '  until it''s lost, once');
SELECT test.move(:'player', 'two', 'buyIn', -900, 0) \g /dev/null
SELECT test.move(:'player', 'two', 'earlyCashOut', 800, 0) \g /dev/null
SELECT pg_temp.play(:'player', 'two', '{400}') \g /dev/null
SELECT test.move(:'player', 'two', 'cashOut', 500, 0) \g /dev/null
SELECT pg_temp.has_stats(:'player', 1300, 1300,
  'roulette 2 rounds, 200 bet, 300 net, 1-1-0, best 400',
  '  and one that wins adds its net, once');

SELECT test.new_player(1000) AS player \gset
SELECT test.move(:'player', 'one', 'buyIn', -1000, 0) \g /dev/null
SELECT test.move(:'player', 'one', 'refund', 1000, 0) \g /dev/null
SELECT pg_temp.has_stats(:'player', 1000, 1000, NULL, 'a refund changes nothing');

-- Rounds saved after their cash-out, with the times they ended at.
SELECT test.new_player(1000) AS player \gset
SELECT test.move(:'player', 'one', 'buyIn', -1000, 0) \g /dev/null
SELECT clock_timestamp() AS won_at \gset
SELECT clock_timestamp() AS lost_at \gset
SELECT test.move(:'player', 'one', 'cashOut', 700, 0) \g /dev/null
SELECT test.move(:'player', 'two', 'buyIn', -700, 0) \g /dev/null
SELECT pg_temp.play(:'player', 'one', '{600}', :'won_at') \g /dev/null
SELECT pg_temp.has_stats(:'player', 700, 1600,
  'roulette 1 rounds, 100 bet, 600 net, 1-0-0, best 600',
  'a round saved after its cash-out raises the peak alone, at another table too');
SELECT pg_temp.play(:'player', 'one', '{-900}', :'lost_at') \g /dev/null
SELECT pg_temp.has_stats(:'player', 700, 1600,
  'roulette 2 rounds, 1000 bet, -300 net, 1-1-0, best 600',
  '  and the next one counts from there');

SELECT pg_temp.seated_in_debt() AS player \gset
SELECT clock_timestamp() AS early_at \gset
SELECT test.move(:'player', 'save-debt', 'grant', 0, -1000) \g /dev/null
SELECT clock_timestamp() AS late_at \gset
SELECT pg_temp.cash_out(:'player', 100, 300) \g /dev/null
SELECT pg_temp.play(:'player', 'one', '{400}', :'early_at') \g /dev/null
SELECT pg_temp.has_stats(:'player', 300, 400,
  'roulette 1 rounds, 100 bet, 400 net, 1-0-0, best 400',
  'one that ended before a grant in its table session leaves the grant out');
SELECT pg_temp.play(:'player', 'one', '{200}', :'late_at') \g /dev/null
SELECT pg_temp.has_stats(:'player', 300, 1600,
  'roulette 2 rounds, 200 bet, 600 net, 2-0-0, best 400',
  '  and one that ended after it adds it');
-- As if the table's clock were ahead, so it seems to end after the top-up of 200.
SELECT pg_temp.play(:'player', 'one', '{50}') \g /dev/null
SELECT pg_temp.has_stats(:'player', 300, 1650,
  'roulette 3 rounds, 300 bet, 650 net, 3-0-0, best 400',
  '  but never the top-up that came with the cash-out');

-- LIVE TABLES

INSERT INTO live_tables (code, creator_id, ip, idempotency_key, created_at)
VALUES ('AAAAAA', :'player', 'unknown', uuidv7(), now());
INSERT INTO table_visits (user_id, code) VALUES (:'player', 'AAAAAA');
SELECT test.fails('UPDATE live_tables SET name = ''x''', '42501',
  'a live table can''t be renamed');
SELECT test.fails('DELETE FROM table_visits', '42501',
  'a visit can''t be deleted by itself');
DELETE FROM live_tables WHERE code = 'AAAAAA';
SELECT test.ok(count(*) = 0, 'deleting a live table takes its visits with it')
FROM table_visits WHERE code = 'AAAAAA';

-- MAKING A TABLE
-- Two a day for a player and three for an IP. The key is the request's.

SELECT test.new_player(0) AS maker, test.new_player(0) AS other \gset
CREATE FUNCTION pg_temp.make(
  code text, maker uuid, ip text, key integer, seconds_later integer DEFAULT 0
) RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws(' ', outcome, table_code)
  FROM create_table(code, maker, ip, lpad(key::text, 32, '0')::uuid, 'Night owls',
    '2026-12-26 12:00+00'::timestamptz + make_interval(secs => seconds_later), 2, 3);
$$;

SELECT test.ok(pg_temp.make('AAAAAA', :'maker', '1', 1) = 'made AAAAAA',
  'create_table makes a table');
SELECT test.ok(
  creator_id = :'maker' AND ip = '1' AND name = 'Night owls' AND seats_taken = 0
    AND created_at = '2026-12-26 12:00+00' AND last_visit_at IS NULL,
  'with what it was given, and nobody there yet')
FROM live_tables WHERE code = 'AAAAAA';
SELECT test.ok(pg_temp.make('BBBBBB', :'maker', '1', 1) = 'repeat AAAAAA',
  'a repeat gets the table it made before');
SELECT test.ok(pg_temp.make('AAAAAA', :'maker', '1', 1) = 'repeat AAAAAA',
  'even when it draws a taken code');
SELECT test.ok(pg_temp.make('AAAAAA', :'other', '1', 1) = 'codeTaken',
  'another player''s request with the same key is no repeat, and a taken code is refused');
SELECT test.ok(count(*) = 1 AND min(creator_id::text) = :'maker',
  'none of those added a table or changed the first')
FROM live_tables;

SELECT test.ok(pg_temp.make('BBBBBB', :'maker', '2', 2) = 'made BBBBBB'
    AND pg_temp.make('CCCCCC', :'maker', '3', 3) = 'tooManyTables',
  'one past the player''s limit is refused, from any IP');
SELECT test.ok(pg_temp.make('AAAAAA', :'maker', '3', 3) = 'tooManyTables',
  'and says so when its code is taken too');
SELECT test.ok(pg_temp.make('CCCCCC', :'maker', '3', 2) = 'repeat BBBBBB',
  'a repeat past the limit still gets its table');
SELECT test.ok(pg_temp.make('CCCCCC', :'other', '1', 1) = 'made CCCCCC'
    AND pg_temp.make('DDDDDD', test.new_player(0), '1', 1) = 'made DDDDDD'
    AND pg_temp.make('EEEEEE', test.new_player(0), '1', 1) = 'tooManyTables',
  'one past the IP''s limit is refused, for any player');

-- VISITING A TABLE

\set new_player_id :other
\set table_code AAAAAA
:visit_table \gset
SELECT test.ok(:'is_there' AND last_visit_at IS NOT NULL AND count(user_id) = 1,
  'a visit to a table is noted, with who made it')
FROM live_tables LEFT JOIN table_visits USING (code)
WHERE code = 'AAAAAA' GROUP BY last_visit_at;
:visit_table \gset
SELECT test.ok(:'is_there' AND count(*) = 1, 'a second visit is noted once')
FROM table_visits WHERE code = 'AAAAAA';
\set table_code ZZZZZZ
:visit_table \gset
SELECT test.ok(NOT :'is_there' AND count(*) = 0, 'a visit to no table says so')
FROM table_visits WHERE code = 'ZZZZZZ';

-- CLEARING TABLES OUT

SELECT test.ok(pg_temp.make('FFFFFF', :'maker', '3', 3, 86399) = 'tooManyTables',
  'tables count until they''re a day old');
SELECT test.ok(count(*) = 4, 'and none goes before that') FROM live_tables;
SELECT test.ok(pg_temp.make('BBBBBB', :'maker', '3', 3, 86400) = 'made BBBBBB',
  'then they don''t, and an unopened one''s code can be used again');
SELECT test.ok(array_agg(code ORDER BY code) = ARRAY['AAAAAA', 'BBBBBB'],
  'the unopened ones are gone, and the one with a visit is kept')
FROM live_tables;

\set table_code AAAAAA
:remove_table
SELECT test.ok(count(*) = 1, 'a table visited in the last day isn''t removed')
FROM live_tables WHERE code = 'AAAAAA';
UPDATE live_tables SET last_visit_at = now() - interval '1 day' WHERE code = 'AAAAAA';
:remove_table
SELECT test.ok(count(*) = 0, 'one that wasn''t is')
FROM live_tables WHERE code = 'AAAAAA';

-- LOBBIES

SELECT test.fails(statement, '42501', what)
FROM (VALUES
  ('UPDATE lobbies SET code = ''x''', 'a lobby''s code can''t be changed'),
  ('UPDATE lobbies SET deployment = ''x''', 'or its deployment'),
  ('UPDATE lobbies SET opened_at = now()', 'or when it opened'),
  ('UPDATE lobbies SET host_id = NULL', 'or its host'),
  ('UPDATE lobbies SET host_ip = ''x''', 'or the host''s IP'),
  ('UPDATE lobbies SET request_key = NULL', 'or the request that made it'),
  ('UPDATE lobbies SET games = ''{roulette}''', 'or its games'),
  ('UPDATE lobby_visits SET object_name = ''x''', 'a visit to a lobby can''t be changed'),
  ('DELETE FROM lobby_visits', 'or deleted by itself'),
  ('UPDATE admin_changes SET reason = ''x''', 'an admin''s change can''t be updated'),
  ('DELETE FROM admin_changes', 'or deleted')
) AS forbidden (statement, what);

SELECT test.new_host() AS host \gset
SELECT test.fails(format('INSERT INTO lobbies (code, deployment, free_seats,
      opened_at, last_visit_at, host_id, host_ip, request_key, name, games)
    VALUES (''AAAAAA'', ''here'', 10, now(), now(), %s)', hosting),
  '23514', what, 'lobbies_host_check')
FROM (VALUES
  (format('%L, ''1'', NULL, NULL, ''{roulette}''', :'host'),
    'a hosted lobby has the request that made it'),
  (format('%L, ''1'', uuidv7(), NULL, NULL', :'host'), 'and its games'),
  ('NULL, NULL, NULL, NULL, ''{roulette}''', 'a public lobby has no games of its own'),
  ('NULL, NULL, NULL, ''Night owls'', NULL', 'or a name')
) AS broken (hosting, what);

-- HOSTING A LOBBY
-- Two a day for a host and three for an IP. The key is the request's.

CREATE FUNCTION pg_temp.host(
  code text, host uuid, ip text, key integer, seconds_later integer DEFAULT 0
) RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws(' ', outcome, lobby_code)
  FROM create_lobby('here', code, host, ip, lpad(key::text, 32, '0')::uuid,
    'Night owls', '{blackjack,blackjack}', 16,
    '2026-12-26 12:00+00'::timestamptz + make_interval(secs => seconds_later), 2, 3);
$$;

SELECT test.new_player(0) AS guest, test.new_host() AS other \gset
UPDATE "user" SET "isAnonymous" = true WHERE "id" = :'guest';
SELECT test.ok(pg_temp.host('AAAAAA', :'guest', '1', 1) = 'notSaved',
  'create_lobby refuses a guest');
SELECT test.ok(pg_temp.host('AAAAAA', test.new_player(0), '1', 1) = 'notSaved',
  'and a player it can''t tell is saved');
SELECT test.ok(count(*) = 0, 'and makes neither a lobby') FROM lobbies;
UPDATE "user" SET "isAnonymous" = false WHERE "id" = :'guest';
SELECT test.ok(pg_temp.host('AAAAAA', :'guest', '1', 1) = 'made AAAAAA',
  'the same request makes one once the guest is saved');
DELETE FROM lobbies;

SELECT test.ok(pg_temp.host('AAAAAA', :'host', '1', 1) = 'made AAAAAA',
  'create_lobby makes a lobby for a saved player');
SELECT test.ok(
  deployment = 'here' AND host_id = :'host' AND host_ip = '1'
    AND request_key = lpad('1', 32, '0')::uuid AND name = 'Night owls'
    AND games = '{blackjack,blackjack}' AND people = 0 AND free_seats = 16
    AND opened_at = '2026-12-26 12:00+00' AND last_visit_at = opened_at
    AND reported_at IS NULL,
  'with what it was given, and nobody there yet')
FROM lobbies WHERE code = 'AAAAAA';
SELECT test.ok(pg_temp.host('BBBBBB', :'host', '1', 1) = 'repeat AAAAAA',
  'a repeat gets the lobby it made before');
SELECT test.ok(pg_temp.host('AAAAAA', :'host', '1', 1) = 'repeat AAAAAA',
  'even when it draws a taken code');
SELECT test.ok(pg_temp.host('AAAAAA', :'other', '1', 1) = 'codeTaken',
  'another host''s request with the same key is no repeat, and a taken code is refused');
SELECT test.ok(count(*) = 1 AND min(host_id::text) = :'host',
  'none of those added a lobby or changed the first')
FROM lobbies;

SELECT test.ok(pg_temp.host('BBBBBB', :'host', '2', 2) = 'made BBBBBB'
    AND pg_temp.host('CCCCCC', :'host', '3', 3) = 'tooManyLobbies',
  'one past the host''s limit is refused, from any IP');
SELECT test.ok(pg_temp.host('AAAAAA', :'host', '3', 3) = 'tooManyLobbies',
  'and says so when its code is taken too');
SELECT test.ok(pg_temp.host('CCCCCC', :'host', '3', 2) = 'repeat BBBBBB',
  'a repeat past the limit still gets its lobby');
SELECT test.ok(pg_temp.host('CCCCCC', :'other', '1', 1) = 'made CCCCCC'
    AND pg_temp.host('DDDDDD', test.new_host(), '1', 1) = 'made DDDDDD'
    AND pg_temp.host('EEEEEE', test.new_host(), '1', 1) = 'tooManyLobbies',
  'one past the IP''s limit is refused, for any host');
SELECT test.ok(pg_temp.host('FFFFFF', :'host', '3', 3, 86399) = 'tooManyLobbies',
  'lobbies count until they''re a day old');
SELECT test.ok(pg_temp.host('FFFFFF', :'host', '3', 3, 86400) = 'made FFFFFF',
  'and then they don''t');
DELETE FROM lobbies;

-- PLACING A PLAYER IN A LOBBY
-- Three people fill one, new ones have ten free seats, and under five is low.

CREATE FUNCTION pg_temp.place(
  player uuid, new_code text, wanted text DEFAULT NULL,
  refused text[] DEFAULT '{}'
) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(lobby_code, 'none') || CASE WHEN has_seat THEN ' seated' ELSE '' END
  FROM place_in_lobby('here', player, wanted, refused, new_code, 10, 3, 5,
    '2026-12-28 10:30Z', '2026-12-28 12:00Z');
$$;
CREATE FUNCTION pg_temp.lobby(
  code text, people integer, free_seats integer, deployment text DEFAULT 'here',
  opened_at timestamptz DEFAULT '2026-12-28 11:00Z'
) RETURNS void LANGUAGE sql AS $$
  INSERT INTO lobbies (code, deployment, people, free_seats, opened_at, last_visit_at)
  VALUES (code, deployment, people, free_seats, opened_at, opened_at);
$$;
SELECT test.new_player(100000) AS player \gset

SELECT test.ok(pg_temp.place(:'player', 'AAAAAA') = 'AAAAAA',
  'place_in_lobby opens a lobby when there''s none');
SELECT test.ok(count(*) = 1 AND min(code || ' ' || people || ' ' || free_seats) = 'AAAAAA 1 10'
    AND min(deployment) = 'here' AND min(opened_at) = '2026-12-28 12:00Z'
    AND min(last_visit_at) = '2026-12-28 12:00Z',
  'with one person, and the seats and the time it was given')
FROM lobbies;
SELECT test.ok(count(*) = 1 AND min(object_name) = 'AAAAAA' AND min(lobby_code) = 'AAAAAA',
  'and the visit is noted')
FROM lobby_visits WHERE user_id = :'player';
SELECT test.ok(pg_temp.place(:'player', 'BBBBBB') = 'AAAAAA', 'the next one goes there too');
SELECT test.ok(count(*) = 1 AND min(people) = 2, 'which adds to its people and opens none')
FROM lobbies;
DELETE FROM lobbies WHERE code = 'AAAAAA';
SELECT test.ok(count(*) = 0, 'deleting a lobby takes its visits with it')
FROM lobby_visits;

SELECT pg_temp.lobby('QUIET2', 1, 10), pg_temp.lobby('BUSY22', 2, 10),
  pg_temp.lobby('FULL22', 3, 10), pg_temp.lobby('SEATED', 2, 0,
    opened_at => '2026-12-28 10:00Z') \g /dev/null
SELECT test.ok(pg_temp.place(:'player', 'NEW222') = 'BUSY22',
  'the fullest with a free seat and too few people to be full comes first');
DELETE FROM lobbies;
SELECT pg_temp.lobby('NEWER2', 1, 10, opened_at => '2026-12-28 11:30Z'),
  pg_temp.lobby('OLDER2', 1, 10) \g /dev/null
SELECT test.ok(pg_temp.place(:'player', 'NEW222') = 'OLDER2', 'and the oldest on a tie');

DELETE FROM lobbies;
SELECT pg_temp.lobby('BUSY22', 2, 10), pg_temp.lobby('SEAT22', 3, 0) \g /dev/null
INSERT INTO ledger (user_id, table_code, ref, kind, balance_change_cents,
  debt_change_cents)
VALUES (:'player', 'SEAT22-roulette-1', test.session(:'player', 'sat'), 'buyIn', -100000, 0);
SELECT test.ok(pg_temp.place(:'player', 'NEW222') = 'SEAT22 seated',
  'the lobby where the player has money comes before it, however full');
SELECT test.ok(pg_temp.place(:'player', 'NEW222', 'SEAT22') = 'SEAT22 seated',
  'which it says when they asked for that one too');
SELECT test.ok(pg_temp.place(:'player', 'NEW222', NULL, '{SEAT22}') = 'BUSY22',
  'but not once it has turned them away');

DELETE FROM lobbies;
SELECT pg_temp.lobby('BUSY22', 2, 10), pg_temp.lobby('SEAT22', 1, 9),
  pg_temp.lobby('WANTED', 30, 0) \g /dev/null
SELECT test.ok(pg_temp.place(:'player', 'NEW222', 'WANTED') = 'WANTED',
  'the one they asked for comes before both, however full');
SELECT test.ok(pg_temp.place(:'player', 'NEW222', 'WANTED', '{WANTED}') = 'SEAT22 seated',
  'but not once it has turned them away');
SELECT test.ok(pg_temp.place(:'player', 'NEW222', 'GONE22') = 'SEAT22 seated',
  'and one that''s closed is passed over');

SELECT test.new_player(100000) AS coded \gset
INSERT INTO ledger (user_id, table_code, ref, kind, balance_change_cents,
  debt_change_cents)
VALUES (:'coded', 'QUIET2', test.session(:'coded', 'sat'), 'buyIn', -100000, 0);
DELETE FROM lobbies;
SELECT pg_temp.lobby('BUSY22', 1, 10), pg_temp.lobby('QUIET2', 0, 10) \g /dev/null
SELECT test.ok(pg_temp.place(:'coded', 'NEW222') = 'BUSY22',
  'a table a player made isn''t in the lobby with the same code');

DELETE FROM lobbies;
SELECT pg_temp.lobby('THERE2', 1, 10, 'there') \g /dev/null
SELECT test.ok(pg_temp.place(:'coded', 'HERE22', 'THERE2') = 'HERE22',
  'another deployment''s lobby is never picked, even when it''s asked for');
SELECT test.ok(people = 1, 'or changed') FROM lobbies WHERE code = 'THERE2';

-- A lobby with one roulette table.
CREATE FUNCTION pg_temp.hosted_lobby(
  code text, host uuid, people integer, free_seats integer,
  opened_at timestamptz DEFAULT '2026-12-28 11:00Z'
) RETURNS void LANGUAGE sql AS $$
  INSERT INTO lobbies (code, deployment, people, free_seats, opened_at,
    last_visit_at, host_id, host_ip, request_key, games)
  VALUES (code, 'here', people, free_seats, opened_at, opened_at, host, '1',
    gen_random_uuid(), '{roulette}');
$$;

DELETE FROM lobbies;
SELECT pg_temp.hosted_lobby('HOSTED', :'host', 2, 8), pg_temp.lobby('FULL22', 3, 10)
  \g /dev/null
SELECT test.ok(pg_temp.place(:'coded', 'NEW222') = 'NEW222',
  'nobody is placed in a hosted lobby, and a new one opens instead');
SELECT test.ok(lobby_code = 'HOSTED' AND games = '{roulette}',
  'one who asks for it goes there, and hears which tables it has')
FROM place_in_lobby('here', :'coded', 'HOSTED', '{}', 'NEW333', 10, 3, 5,
  '2026-12-28 10:30Z', '2026-12-28 12:00Z');
SELECT test.ok(lobby_code = 'NEW222' AND games IS NULL, 'which a public one doesn''t say')
FROM place_in_lobby('here', :'coded', NULL, '{}', 'NEW333', 10, 3, 5,
  '2026-12-28 10:30Z', '2026-12-28 12:00Z');
SELECT test.new_player(100000) AS hosted_player \gset
INSERT INTO ledger (user_id, table_code, ref, kind, balance_change_cents,
  debt_change_cents)
VALUES (:'hosted_player', 'HOSTED-roulette-1',
  test.session(:'hosted_player', 'sat'), 'buyIn', -100000, 0);
SELECT test.ok(pg_temp.place(:'hosted_player', 'NEW333') = 'HOSTED seated',
  'one with money there goes there without asking');

-- OPENING ONE AHEAD OF NEED

DELETE FROM lobbies;
SELECT pg_temp.hosted_lobby('HOSTED', :'host', 1, 8), pg_temp.lobby('BUSY22', 1, 4)
  \g /dev/null
SELECT pg_temp.place(:'coded', 'NEW222') \g /dev/null
SELECT test.ok(count(*) = 1, 'a hosted lobby''s free seats don''t stop one opening')
FROM lobbies WHERE code = 'NEW222';

DELETE FROM lobbies;
SELECT pg_temp.lobby('FULL22', 3, 10), pg_temp.lobby('BUSY22', 1, 5) \g /dev/null
SELECT test.ok(pg_temp.place(:'coded', 'NEW222') = 'BUSY22',
  'a player goes to the lobby with the last free seats');
SELECT test.ok(count(*) = 2, 'and with just enough of them none is opened') FROM lobbies;

DELETE FROM lobbies;
SELECT pg_temp.lobby('THERE2', 0, 10, 'there'), pg_temp.lobby('FULL22', 3, 10),
  pg_temp.lobby('BUSY22', 1, 4) \g /dev/null
SELECT test.ok(pg_temp.place(:'coded', 'NEW222') = 'BUSY22',
  'with one fewer they still go there');
SELECT test.ok(people = 0 AND free_seats = 10, 'and one is opened, with nobody in it')
FROM lobbies WHERE code = 'NEW222';

DELETE FROM lobbies;
SELECT pg_temp.lobby('BUSY22', 2, 10) \g /dev/null
SELECT test.ok(pg_temp.place(:'coded', 'NEW222') = 'BUSY22',
  'a player can have the last place in the last lobby');
SELECT test.ok(count(*) = 2, 'which opens the next') FROM lobbies;

DELETE FROM lobbies;
SELECT pg_temp.lobby('TAKEN2', 0, 10, 'there') \g /dev/null
SELECT test.ok(pg_temp.place(:'coded', 'TAKEN2') = 'none', 'a taken code opens no lobby');
SELECT test.ok(count(*) = 1 AND min(people) = 0 AND min(deployment) = 'there',
  'and changes nothing')
FROM lobbies;
SELECT pg_temp.lobby('BUSY22', 1, 4) \g /dev/null
SELECT test.ok(pg_temp.place(:'coded', 'TAKEN2') = 'BUSY22',
  'a player with somewhere to go gets there all the same');

-- TAKING AWAY A LOBBY WHOSE OBJECT IS LOST
-- It has said nothing and been sent nobody since 10:30.

CREATE FUNCTION pg_temp.old_lobby(
  code text, people integer DEFAULT 1, deployment text DEFAULT 'here'
) RETURNS void LANGUAGE sql AS $$
  SELECT pg_temp.lobby(code, people, 10, deployment, '2026-12-28 10:00Z');
$$;
CREATE FUNCTION pg_temp.codes() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(code, ' ' ORDER BY code) FROM lobbies;
$$;

DELETE FROM lobbies;
SELECT pg_temp.lobby('BUSY22', 2, 10), pg_temp.old_lobby('FULL22', 3),
  pg_temp.old_lobby('LOST22'), pg_temp.old_lobby('SAID22'),
  pg_temp.old_lobby('SEAT22'), pg_temp.old_lobby('SENT22'),
  pg_temp.old_lobby('STALE2'), pg_temp.old_lobby('THERE2', deployment => 'there')
  \g /dev/null
UPDATE lobbies SET reported_at = '2026-12-28 10:15Z' WHERE code = 'STALE2';
UPDATE lobbies SET reported_at = '2026-12-28 10:30Z' WHERE code = 'SAID22';
UPDATE lobbies SET last_visit_at = '2026-12-28 10:30Z' WHERE code = 'SENT22';
SELECT pg_temp.place(:'coded', 'NEW222') \g /dev/null
SELECT test.ok(pg_temp.codes() = 'BUSY22 SAID22 SEAT22 SENT22 THERE2',
  'a placing takes away the lost lobbies, and none that spoke, had a visit or has money at it');

DELETE FROM lobbies;
SELECT pg_temp.lobby('BUSY22', 1, 4), pg_temp.old_lobby('LOST22', 0),
  pg_temp.old_lobby('LOST23', 0) \g /dev/null
SELECT pg_temp.place(:'coded', 'NEW222', 'BUSY22') \g /dev/null
SELECT test.ok(pg_temp.codes() = 'BUSY22 LOST23',
  'and leaves one when the others would have too few free seats');

DELETE FROM lobbies;
SELECT pg_temp.old_lobby('LOST22') \g /dev/null
SELECT test.ok(pg_temp.place(:'coded', 'NEW222', 'LOST22') = 'LOST22'
    AND pg_temp.codes() = 'LOST22',
  'a player can still be sent to one, which isn''t lost then');

-- A hosted one gets a day more, so until 10:30 the day before. The public one has
-- too few free seats for any of its own to go, and its code can't open another.
DELETE FROM lobbies;
SELECT pg_temp.lobby('BUSY22', 1, 4),
  pg_temp.hosted_lobby('HOSTED', :'host', 0, 8, '2026-12-27 10:00Z'),
  pg_temp.hosted_lobby('LOST22', :'host', 0, 8, '2026-12-27 10:00Z'),
  pg_temp.hosted_lobby('SAID22', :'host', 0, 8, '2026-12-27 10:00Z'),
  pg_temp.hosted_lobby('SENT22', :'host', 0, 8, '2026-12-27 10:30Z'),
  pg_temp.hosted_lobby('STALE2', :'host', 1, 8, '2026-12-27 10:00Z') \g /dev/null
UPDATE lobbies SET reported_at = '2026-12-27 10:15Z' WHERE code = 'STALE2';
UPDATE lobbies SET reported_at = '2026-12-27 10:30Z' WHERE code = 'SAID22';
SELECT pg_temp.place(:'coded', 'BUSY22') \g /dev/null
SELECT test.ok(pg_temp.codes() = 'BUSY22 HOSTED SAID22 SENT22',
  'a hosted lobby goes a day later on the same terms, whatever the others have free');

DELETE FROM lobbies;
SELECT pg_temp.lobby('BUSY22', 1, 4), pg_temp.old_lobby('LOST22', 0),
  pg_temp.hosted_lobby('HOSTED', :'host', 0, 8) \g /dev/null
SELECT pg_temp.place(:'coded', 'NEW222', 'BUSY22') \g /dev/null
SELECT test.ok(pg_temp.codes() = 'BUSY22 HOSTED LOST22',
  'and its free seats don''t let a lost public one go');

-- CLOSING A LOBBY

CREATE FUNCTION pg_temp.close(
  code text, empty_since timestamptz DEFAULT '2026-12-28 11:00Z',
  deployment text DEFAULT 'here'
) RETURNS boolean LANGUAGE sql AS $$
  SELECT close_lobby(deployment, code, empty_since, 3, 5);
$$;

DELETE FROM lobbies;
SELECT pg_temp.lobby('EMPTY2', 0, 10) \g /dev/null
SELECT test.ok(NOT pg_temp.close('EMPTY2'), 'the last lobby doesn''t close');
SELECT pg_temp.lobby('THERE2', 0, 10, 'there'), pg_temp.lobby('FULL22', 3, 10),
  pg_temp.lobby('BUSY22', 1, 4) \g /dev/null
SELECT test.ok(NOT pg_temp.close('EMPTY2'),
  'or one the others would have too few free seats without');
UPDATE lobbies SET free_seats = 5 WHERE code = 'BUSY22';
SELECT test.ok(NOT pg_temp.close('EMPTY2', '2026-12-28 10:59:59Z'),
  'or one someone has been sent to since it emptied');
SELECT test.ok(NOT pg_temp.close('EMPTY2', deployment => 'there'),
  'or one of another deployment''s');
SELECT test.ok(count(*) = 4, 'none of those closed one') FROM lobbies;
SELECT test.ok(pg_temp.close('EMPTY2'), 'one with none of those does');
SELECT test.ok(count(*) = 0, 'and it''s gone') FROM lobbies WHERE code = 'EMPTY2';
SELECT test.ok(NOT pg_temp.close('EMPTY2'), 'closing it again says no');

DELETE FROM lobbies;
SELECT pg_temp.lobby('EMPTY2', 0, 4), pg_temp.hosted_lobby('EMPTY3', :'host', 0, 8)
  \g /dev/null
SELECT test.ok(NOT pg_temp.close('EMPTY2'),
  'a hosted lobby''s free seats don''t let the last public one close');
SELECT test.ok(NOT pg_temp.close('EMPTY3', '2026-12-28 10:59:59Z'),
  'a hosted one someone has been sent to since it emptied stays');
SELECT test.ok(pg_temp.close('EMPTY3'),
  'and it closes otherwise, whatever the others have free');

-- With money at a table of its own, whatever its object knows of it. HOSTED has
-- hosted_player's from before.
SELECT test.new_player(100000) AS sitter \gset
DELETE FROM lobbies;
SELECT pg_temp.lobby('BUSY22', 1, 10), pg_temp.lobby('MONEY2', 0, 10),
  pg_temp.hosted_lobby('HOSTED', :'host', 0, 8) \g /dev/null
INSERT INTO ledger (user_id, table_code, ref, kind, balance_change_cents,
  debt_change_cents)
VALUES (:'sitter', 'MONEY2-roulette-1', test.session(:'sitter', 'left'), 'buyIn', -100000, 0);
SELECT test.ok(NOT pg_temp.close('MONEY2'), 'a lobby with money at a table stays');
SELECT test.ok(NOT pg_temp.close('HOSTED'), 'and so does a hosted one');
INSERT INTO ledger (user_id, table_code, ref, kind, balance_change_cents,
  debt_change_cents)
VALUES (:'sitter', 'MONEY2-roulette-1', test.session(:'sitter', 'left'), 'cashOut',
    100000, 0),
  (:'hosted_player', 'HOSTED-roulette-1', test.session(:'hosted_player', 'sat'),
    'cashOut', 0, 0);
SELECT test.ok(pg_temp.close('MONEY2'), 'and it closes once that''s cashed out');
SELECT test.ok(pg_temp.close('HOSTED'), 'and so does a hosted one, even for nothing');

INSERT INTO ledger (user_id, table_code, ref, kind, balance_change_cents,
  debt_change_cents)
VALUES (:'sitter', 'MADE22', test.session(:'sitter', 'made'), 'buyIn', -100000, 0);
SELECT pg_temp.lobby('MADE22', 0, 10) \g /dev/null
SELECT test.ok(pg_temp.close('MADE22'),
  'money at a table a player made doesn''t keep the lobby with the same code');

-- VISITING A LOBBY'S TABLE

\set deployment here
\set lobby_code SEAT22
\set lobby_table_name SEAT22-roulette-1
\set lobby_table_game roulette
\set lobby_table_number 1
\set is_listed false
DELETE FROM lobbies;
SELECT pg_temp.lobby('SEAT22', 0, 10) \g /dev/null
\set new_player_id :player
:visit_lobby_table \gset
SELECT test.ok(:'is_there' AND last_visit_at > opened_at AND count(object_name) = 1
    AND min(object_name) = 'SEAT22-roulette-1',
  'a player with money at a table that''s out of the config can go there')
FROM lobbies LEFT JOIN lobby_visits ON lobby_code = code GROUP BY code;
\set new_player_id :coded
:visit_lobby_table \gset
SELECT test.ok(NOT :'is_there', 'anyone else can''t');
\set is_listed true
\set deployment there
:visit_lobby_table \gset
SELECT test.ok(NOT :'is_there', 'and nobody can from another deployment');
SELECT test.ok(count(*) = 0, 'neither of which is noted')
FROM lobby_visits WHERE user_id = :'coded';
\set deployment here
:visit_lobby_table \gset
SELECT test.ok(:'is_there' AND count(*) = 1, 'anyone can go to one in the config')
FROM lobby_visits WHERE user_id = :'coded';

DELETE FROM lobbies;
SELECT pg_temp.hosted_lobby('SEAT22', :'host', 0, 8) \g /dev/null
\set is_listed false
:visit_lobby_table \gset
SELECT test.ok(:'is_there',
  'anyone can go to a table a hosted lobby has, whether or not it''s in the config');
\set is_listed true
\set lobby_table_name SEAT22-roulette-2
\set lobby_table_number 2
:visit_lobby_table \gset
SELECT test.ok(NOT :'is_there', 'but not to one past how many it has of the game');
\set lobby_table_name SEAT22-blackjack-1
\set lobby_table_game blackjack
\set lobby_table_number 1
:visit_lobby_table \gset
SELECT test.ok(NOT :'is_there', 'or of a game it doesn''t have, though the config does');
SELECT test.new_player(100000) AS new_player_id \gset
INSERT INTO ledger (user_id, table_code, ref, kind, balance_change_cents,
  debt_change_cents)
VALUES (:'new_player_id', 'SEAT22-blackjack-1',
  test.session(:'new_player_id', 'sat'), 'buyIn', -100000, 0);
:visit_lobby_table \gset
SELECT test.ok(:'is_there', 'unless they have money there');
