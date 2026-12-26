-- Run as aceface_worker. :player_rounds, :refund and :cash_out are the queries of
-- those names in queries.sql, which run.sh passes in.

SELECT test.ok(current_user = 'aceface_worker', 'these run as the Worker');

SELECT test.fails('SELECT added_later()', '42501',
  'a function the owner adds later is closed to the Worker');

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
  ('INSERT INTO open_sittings VALUES (uuidv7(), ''main'', ''x'')',
    'an open sitting can''t be inserted'),
  ('UPDATE open_sittings SET ref = ''x''', 'an open sitting can''t be updated'),
  ('DELETE FROM open_sittings', 'an open sitting can''t be deleted')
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

SELECT uuidv7() AS sitting \gset
SELECT test.move(:'player', :'sitting', 'buyIn', -100500, 0) \g /dev/null
SELECT test.ok(count(*) = 1, 'a buy-in opens a sitting')
FROM open_sittings WHERE user_id = :'player' AND ref = :'sitting';
SELECT test.move(:'player', :'sitting', 'earlyCashOut', 100, 0) \g /dev/null
SELECT test.ok(count(*) = 1, 'an early cash-out leaves it open')
FROM open_sittings WHERE user_id = :'player';
SELECT test.move(:'player', :'sitting', 'cashOut', 0, 0) \g /dev/null
SELECT test.ok(count(*) = 0, 'a cash-out ends it, even one of nothing')
FROM open_sittings WHERE user_id = :'player';

-- A REFUND IS WHAT ITS BUY-IN TOOK

SELECT test.new_player(100000) AS player \gset
SELECT test.fails(format('SELECT test.move(%L, ''none'', ''refund'', 1, 0)', :'player'),
  '23514', 'a refund with no buy-in can''t give anything');
SELECT test.move(:'player', 'none', 'refund', 0, 0) \g /dev/null
SELECT test.ok(count(*) = 1, 'a refund of nothing is kept')
FROM ledger WHERE user_id = :'player' AND ref = 'none';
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

-- MONEY COMES BACK ONLY FROM AN OPEN SITTING

SELECT test.new_player(100000) AS player \gset
SELECT test.fails(format('SELECT test.move(%L, ''none'', %L, 0, 0)', :'player', kind),
  '23514', format('%s with no buy-in fails', kind))
FROM (VALUES ('earlyCashOut'), ('cashOut')) AS payouts (kind);

SELECT test.move(:'player', 'one', 'buyIn', -100000, 0) \g /dev/null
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

-- EVERY ORDER OF THE FOUR KINDS ON ONE SITTING
-- Five in a row, so each also comes twice, and after ones that failed.

CREATE FUNCTION pg_temp.sitting(kinds text[]) RETURNS text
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
          WHERE user_id = player AND ref = 'one' AND ledger.kind = 'buyIn'), 0)
      END, 0);
    EXCEPTION WHEN check_violation THEN
      NULL;
    END;
  END LOOP;
  RETURN (
    SELECT concat_ws(', ', string_agg(ledger.kind, ', ' ORDER BY id), balance_cents)
    FROM wallets
    LEFT JOIN ledger ON ledger.user_id = wallets.user_id AND ref = 'one'
    WHERE wallets.user_id = player GROUP BY balance_cents
  );
END;
$$;
WITH kinds (kind) AS (
  VALUES ('buyIn'), ('earlyCashOut'), ('cashOut'), ('refund')
), endings AS MATERIALIZED (
  SELECT pg_temp.sitting(ARRAY[a.kind, b.kind, c.kind, d.kind, e.kind]) AS ending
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
\set new_sitting_ref one
\set seated_sitting_ref one

SELECT test.new_player(40000) AS new_player_id \gset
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
SELECT test.move(:'new_player_id', 'one', 'buyIn', -40000, 0) \g /dev/null
\o /dev/null
:refund
\o
SELECT test.ok(balance_cents = 40000, 'one who didn''t save gets the refund alone')
FROM wallets WHERE user_id = :'new_player_id';

\set cash_out_cents 30000
SELECT test.new_player(100000) AS seated_player_id \gset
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
SELECT test.move(:'seated_player_id', 'one', 'buyIn', -100000, 0) \g /dev/null
\o /dev/null
:cash_out
\o
SELECT test.ok(balance_cents = 30000, 'one who didn''t save gets the cash-out alone')
FROM wallets WHERE user_id = :'seated_player_id';

SELECT test.new_player(100000) AS seated_player_id \gset
SELECT test.move(:'seated_player_id', 'two', 'buyIn', 0, 0) \g /dev/null
SELECT test.move(:'seated_player_id', 'one', 'buyIn', -100000, 0) \g /dev/null
SELECT test.move(:'seated_player_id', 'save-debt', 'grant', 0, 0) \g /dev/null
\o /dev/null
:cash_out
\o
SELECT test.ok(balance_cents = 30000, 'with money at another table, the top-up waits')
FROM wallets WHERE user_id = :'seated_player_id';
\set seated_sitting_ref two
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
    balance_change, debt_change, sitting),
  '23514', format('a %s of %s, with %s of debt%s, fails', kind, balance_change,
    debt_change, CASE WHEN sitting IS NULL THEN '' ELSE ' and a sitting' END),
  broken)
FROM (VALUES
  (:'player', 'grant', -1, 0, NULL, 'ledger_signs_check'),
  (:'player', 'grant', 0, 1, NULL, 'ledger_signs_check'),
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
  (:'seated', 'cashOut', 100, 0, uuidv7(), 'ledger_sitting_ref_check')
) AS wrong (player, kind, balance_change, debt_change, sitting, broken);

INSERT INTO "user" ("name", "email", "emailVerified")
VALUES ('Guest 0001', gen_random_uuid() || '@example.com', false)
RETURNING "id" AS walletless \gset
SELECT test.fails(format('SELECT test.move(%L, ''x'', %L, 0, 0)', :'walletless', kind),
  '23503', format('a %s for a player with no wallet fails', kind))
FROM (VALUES ('cashOut'), ('refund')) AS payouts (kind);

SELECT test.fails(
  format('INSERT INTO ledger (user_id, table_code, ref, kind,
    balance_change_cents, debt_change_cents) VALUES (%L, %L, ''x'', %L, 0, 0)',
    :'player', table_code, kind),
  '23514', format('a %s with the table code %s fails', kind, table_code),
  'ledger_table_code_check')
FROM (VALUES ('wallet', 'buyIn'), ('main', 'grant')) AS wrong (table_code, kind);

SELECT test.ok(balance_cents = 0 AND debt_cents = 0 AND count(ref) = 1,
  'none of those paid the seated player or ended their sitting')
FROM wallets LEFT JOIN open_sittings USING (user_id)
WHERE user_id = :'seated' GROUP BY balance_cents, debt_cents;
SELECT test.ok(balance_cents = 6000 AND debt_cents = 5000,
  'none of those changed the wallet')
FROM wallets WHERE user_id = :'player';
SELECT test.ok(count(*) = 2, 'none of those left a row')
FROM ledger WHERE user_id = :'player';
SELECT test.ok(count(*) = 0, 'none of those opened a sitting')
FROM open_sittings WHERE user_id = :'player';

-- THE STORED TOTALS

SELECT test.new_player(100000) AS player \gset
SELECT uuidv7() AS sitting \gset
SELECT test.move(:'player', :'sitting', 'buyIn', -100000, 0) \g /dev/null
SELECT test.move(:'player', 'seat', 'marker', 0, 100000, :'sitting') \g /dev/null
SELECT test.move(:'player', :'sitting', 'cashOut', 130000, 0) \g /dev/null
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
    jsonb_build_object('seat', 1, 'userId', :'player', 'sittingRef', uuidv7(),
      'wageredCents', 100, 'netCents', 3500),
    jsonb_build_object('seat', 2, 'userId', :'player', 'sittingRef', uuidv7(),
      'wageredCents', 100, 'netCents', -100)),
  '[]', '{"pocket": "17"}') AS saved \gset
SELECT test.ok(:'saved' AND count(*) = 2,
  'a roulette round is saved with no hands, and one player can have two seats')
FROM round_players
JOIN rounds ON rounds.id = round_id
JOIN tables ON tables.id = table_id
WHERE instance_id = :'instance';

SELECT uuidv7() AS instance \gset
SELECT jsonb_build_array(jsonb_build_object('seat', 1, 'userId', :'player',
  'sittingRef', uuidv7(), 'wageredCents', 100, 'netCents', 100)) AS players \gset
SELECT '[{"seat": 1, "hand": 0, "betCents": 100, "netCents": 100, "result": "win", "isDoubled": false, "isNatural": false, "moves": "S", "bestMoves": "S"}]' AS hands \gset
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
SELECT test.ok(count(*) = 0, 'none of those left a table or a round')
FROM tables WHERE instance_id = :'instance';
SELECT test.ok(pg_temp.save(:'instance', 1, 'blackjack', 312, 0, :'players', :'hands')
    AND NOT pg_temp.save(:'instance', 1, 'blackjack', 312, 0, '[]', '[]'),
  'a round that''s saved still says so, whatever comes with it again');

SELECT test.fails(format('SELECT pg_temp.save(%L, 2, %L, NULL, NULL, %L, ''[]'')',
    :'instance', game, :'players'), '23514',
  format('a round with no hands at a stored blackjack table, sent as %s, is refused',
    coalesce(game, 'null')))
FROM (VALUES ('roulette'), (NULL)) AS wrong (game);

SELECT :'players'::jsonb || jsonb_build_array(jsonb_build_object('seat', 2,
  'userId', :'player', 'sittingRef', uuidv7(), 'wageredCents', 100,
  'netCents', 100)) AS two_players \gset
SELECT test.fails(format('SELECT pg_temp.save(%L, 2, ''blackjack'', 312, 0, %L, %L)',
    :'instance', :'two_players', :'hands'), '23514',
  'a blackjack round with a seat that has no hand is refused');

-- A PAGE OF ROUNDS
-- The oldest round has two seats of one player's, and 49 newer ones have one.

SELECT test.new_player(0) AS player_id \gset
SELECT uuidv7() AS instance \gset
SELECT pg_temp.save(:'instance', seq, 'roulette', NULL, NULL,
  jsonb_path_query_array(replace(:'two_players', :'player', :'player_id')::jsonb,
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
