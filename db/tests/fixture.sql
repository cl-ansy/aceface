-- Four made-up players and eleven rounds, saved the way the Worker would, for
-- queries.sql to be asked about. queries.expected has the answers.
--
-- Ann won all four of her hands. Bob lost everything twice: he took a marker at
-- the seat after the first and went bankrupt after the second. Cat is still
-- sitting at a roulette table Ann made. Eve saved her account in the middle of a
-- table session, which cleared her debt.

\set ann 00000000-0000-7000-8000-00000000000a
\set bob 00000000-0000-7000-8000-00000000000b
\set cat 00000000-0000-7000-8000-00000000000c
\set dan 00000000-0000-7000-8000-00000000000d
\set eve 00000000-0000-7000-8000-00000000000e
\set main_instance 11111111-0000-4000-8000-000000000001
\set wheel_instance 11111111-0000-4000-8000-000000000002
\set cat_instance 11111111-0000-4000-8000-000000000003
\set eve_instance 11111111-0000-4000-8000-000000000004
\set ann_session aaaaaaaa-0000-4000-8000-000000000001
\set bob_session bbbbbbbb-0000-4000-8000-000000000001
\set bob_second bbbbbbbb-0000-4000-8000-000000000002
\set cat_refunded cccccccc-0000-4000-8000-000000000001
\set cat_session cccccccc-0000-4000-8000-000000000002
\set eve_session eeeeeeee-0000-4000-8000-000000000001
\set eve_second eeeeeeee-0000-4000-8000-000000000002
\set rules '{"deckCount": 6, "surrender": "late", "minBetCents": 100}'
\set wheel_rules '{"minBetCents": 100, "maxBetCents": null}'

INSERT INTO "user" ("id", "name", "username", "email", "emailVerified", "isAnonymous")
VALUES (:'ann', 'Guest 0001', 'ann', 'ann@example.com', true, false),
  (:'bob', 'Guest 0002', NULL, 'temp-bob@example.com', false, true),
  (:'cat', 'Guest 0003', NULL, 'temp-cat@example.com', false, true),
  (:'dan', 'Guest 0004', NULL, 'temp-dan@example.com', false, true),
  (:'eve', 'Guest 0005', 'eve', 'eve@example.com', true, false);

INSERT INTO live_tables
  (code, creator_id, ip, idempotency_key, name, seats_taken, created_at, last_visit_at)
VALUES ('R7K2PQM', :'ann', '192.0.2.1', uuidv7(), 'Lucky wheel', 0, now(), NULL),
  ('AB23CD', :'ann', '192.0.2.1', uuidv7(), NULL, 5, now(), now()),
  ('XY45ZW', :'ann', '192.0.2.1', uuidv7(), 'Never opened', 0, now() - interval '2 days', NULL);

INSERT INTO password_guesses (email, ip, guessed_at)
VALUES ('ann@example.com', '192.0.2.1', now()),
  ('ann@example.com', '192.0.2.2', now()),
  ('ann@example.com', '192.0.2.1', now() - interval '1 hour');

CREATE FUNCTION pg_temp.move(
  player uuid, table_code text, ref text, kind text, balance_change bigint,
  debt_change bigint, table_session uuid DEFAULT NULL
) RETURNS void LANGUAGE sql AS $$
  INSERT INTO ledger (user_id, table_code, ref, kind, balance_change_cents,
    debt_change_cents, table_session_id)
  VALUES (player, table_code, ref, kind, balance_change, debt_change, table_session);
$$;

SELECT pg_temp.move(:'ann', 'wallet', 'signup', 'grant', 100000, 0);
SELECT pg_temp.move(:'bob', 'wallet', 'signup', 'grant', 100000, 0);
SELECT pg_temp.move(:'cat', 'wallet', 'signup', 'grant', 100000, 0);
SELECT pg_temp.move(:'ann', 'main', :'ann_session', 'buyIn', -100000, 0);
SELECT pg_temp.move(:'bob', 'main', :'bob_session', 'buyIn', -100000, 0);

-- 1. Ann draws to a five-card 21. Bob hits where he should stand, and busts.
SELECT save_round(:'main_instance', 'main', 'blackjack', :'rules', 50,
  clock_timestamp(), '20', 312::smallint, 0::smallint,
  jsonb_build_array(
    jsonb_build_object('seat', 1, 'userId', :'ann', 'tableSessionId', :'ann_session', 'wageredCents', 1000, 'netCents', 1000),
    jsonb_build_object('seat', 2, 'userId', :'bob', 'tableSessionId', :'bob_session', 'wageredCents', 2000, 'netCents', -2000)),
  '[{"seat": 1, "hand": 0, "betCents": 1000, "netCents": 1000, "result": "win", "isDoubled": false, "isNatural": false, "moves": "HHH", "basicMoves": "HHH"},
    {"seat": 2, "hand": 1, "betCents": 2000, "netCents": -2000, "result": "bust", "isDoubled": false, "isNatural": false, "moves": "H", "basicMoves": "S"}]',
  '{"dealer": ["S6", "HT", "D4"], "departedSeats": [], "insurance": [], "hands": [
    {"seat": 1, "hand": 0, "cards": ["H2", "S3", "D4", "C5", "H7"], "betCents": 1000, "doubled": false, "natural": false, "result": "win", "netCents": 1000},
    {"seat": 2, "hand": 1, "cards": ["HT", "S6", "DK"], "betCents": 2000, "doubled": false, "natural": false, "result": "bust", "netCents": -2000}]}');

-- 2. Ann has a blackjack, all hearts, with 5 decks left and the count at 10.
SELECT save_round(:'main_instance', 'main', 'blackjack', :'rules', 80,
  clock_timestamp(), '16', 260::smallint, 10::smallint,
  jsonb_build_array(
    jsonb_build_object('seat', 1, 'userId', :'ann', 'tableSessionId', :'ann_session', 'wageredCents', 2000, 'netCents', 3000)),
  '[{"seat": 1, "hand": 0, "betCents": 2000, "netCents": 3000, "result": "blackjack", "isDoubled": false, "isNatural": true, "moves": "", "basicMoves": ""}]',
  '{"dealer": ["S6", "HT"], "departedSeats": [], "insurance": [], "hands": [
    {"seat": 1, "hand": 0, "cards": ["HA", "HK"], "betCents": 2000, "doubled": false, "natural": true, "result": "blackjack", "netCents": 3000}]}');

-- 3. Against an ace, with 4 decks left and the count at 8, Ann loses 20 credits
-- of insurance, splits eights, doubles the first and wins both.
SELECT save_round(:'main_instance', 'main', 'blackjack', :'rules', 120,
  clock_timestamp(), '17', 208::smallint, 8::smallint,
  jsonb_build_array(
    jsonb_build_object('seat', 1, 'userId', :'ann', 'tableSessionId', :'ann_session', 'wageredCents', 14000, 'netCents', 10000)),
  '[{"seat": 1, "hand": 0, "betCents": 8000, "netCents": 8000, "result": "win", "isDoubled": true, "isNatural": false, "moves": "IPD", "basicMoves": "NPD"},
    {"seat": 1, "hand": 1, "betCents": 4000, "netCents": 4000, "result": "win", "isDoubled": false, "isNatural": false, "moves": "S", "basicMoves": "S"}]',
  '{"dealer": ["CA", "D6"], "departedSeats": [], "insurance": [{"seat": 1, "netCents": -2000}], "hands": [
    {"seat": 1, "hand": 0, "cards": ["H8", "S3", "HT"], "betCents": 8000, "doubled": true, "natural": false, "result": "win", "netCents": 8000},
    {"seat": 1, "hand": 1, "cards": ["C8", "DT"], "betCents": 4000, "doubled": false, "natural": false, "result": "win", "netCents": 4000}]}');

SELECT pg_temp.move(:'ann', 'main', :'ann_session', 'cashOut', 114000, 0);

-- 4. Bob loses the 980 credits he has left.
SELECT save_round(:'main_instance', 'main', 'blackjack', :'rules', 140,
  clock_timestamp(), '19', 156::smallint, -3::smallint,
  jsonb_build_array(
    jsonb_build_object('seat', 2, 'userId', :'bob', 'tableSessionId', :'bob_session', 'wageredCents', 98000, 'netCents', -98000)),
  '[{"seat": 2, "hand": 0, "betCents": 98000, "netCents": -98000, "result": "lose", "isDoubled": false, "isNatural": false, "moves": "S", "basicMoves": "H"}]',
  '{"dealer": ["ST", "H9"], "departedSeats": [], "insurance": [], "hands": [
    {"seat": 2, "hand": 0, "cards": ["HT", "S4"], "betCents": 98000, "doubled": false, "natural": false, "result": "lose", "netCents": -98000}]}');

SELECT pg_temp.move(:'bob', 'wallet', 'dddddddd-0000-4000-8000-000000000001', 'marker', 0, 100000, :'bob_session');

-- 5. Bob doubles with the last of his marker, and wins.
SELECT save_round(:'main_instance', 'main', 'blackjack', :'rules', 160,
  clock_timestamp(), 'bust', 150::smallint, -3::smallint,
  jsonb_build_array(
    jsonb_build_object('seat', 2, 'userId', :'bob', 'tableSessionId', :'bob_session', 'wageredCents', 100000, 'netCents', 100000)),
  '[{"seat": 2, "hand": 0, "betCents": 100000, "netCents": 100000, "result": "win", "isDoubled": true, "isNatural": false, "moves": "D", "basicMoves": "D"}]',
  '{"dealer": ["S6", "HT", "DT"], "departedSeats": [], "insurance": [], "hands": [
    {"seat": 2, "hand": 0, "cards": ["C5", "D6", "HT"], "betCents": 100000, "doubled": true, "natural": false, "result": "win", "netCents": 100000}]}');

SELECT pg_temp.move(:'bob', 'main', :'bob_session', 'cashOut', 200000, 0);
SELECT pg_temp.move(:'bob', 'wallet', 'dddddddd-0000-4000-8000-000000000002', 'repayment', -60000, -60000);
SELECT pg_temp.move(:'bob', 'roulette', :'bob_second', 'buyIn', -140000, 0);

-- 6. Bob puts all of it on red, and it's 17.
SELECT save_round(:'wheel_instance', 'roulette', 'roulette', :'wheel_rules', 9,
  clock_timestamp(), '17', NULL, NULL,
  jsonb_build_array(
    jsonb_build_object('seat', 4, 'userId', :'bob', 'tableSessionId', :'bob_second', 'wageredCents', 140000, 'netCents', -140000)),
  '[]',
  '{"pocket": "17", "seats": [{"seat": 4, "bets": {"red": 140000}, "netCents": -140000}]}');

SELECT pg_temp.move(:'bob', 'roulette', :'bob_second', 'cashOut', 0, 0);
SELECT pg_temp.move(:'bob', 'wallet', '2026-12-26', 'bankruptcy', 100000, -40000);

-- 7. Cat's first sit is refunded. She sits again and wins 35 credits on 17.
SELECT pg_temp.move(:'cat', 'R7K2PQM', :'cat_refunded', 'buyIn', -100000, 0);
SELECT pg_temp.move(:'cat', 'R7K2PQM', :'cat_refunded', 'refund', 100000, 0);
SELECT pg_temp.move(:'cat', 'R7K2PQM', :'cat_session', 'buyIn', -100000, 0);
SELECT save_round(:'cat_instance', 'R7K2PQM', 'roulette', :'wheel_rules', 6,
  clock_timestamp(), '17', NULL, NULL,
  jsonb_build_array(
    jsonb_build_object('seat', 1, 'userId', :'cat', 'tableSessionId', :'cat_session', 'wageredCents', 100, 'netCents', 3500)),
  '[]',
  '{"pocket": "17", "seats": [{"seat": 1, "bets": {"17": 100}, "netCents": 3500}]}');

-- 8 to 11. Eve loses it all, takes a marker and wins 500 credits. Saving her
-- account then clears the 1,000 she owes. She wins 1,000 more, which has her at
-- 2,500 with no debt, loses 2,000 and leaves.
CREATE FUNCTION pg_temp.eve_round(
  instance uuid, rules jsonb, player uuid, table_session uuid, seq bigint, wagered bigint, net bigint
) RETURNS void LANGUAGE sql AS $$
  SELECT save_round(instance, 'roulette', 'roulette', rules, seq, clock_timestamp(),
    CASE WHEN net > 0 THEN '18' ELSE '17' END, NULL, NULL,
    jsonb_build_array(jsonb_build_object('seat', 1, 'userId', player,
      'tableSessionId', table_session, 'wageredCents', wagered, 'netCents', net)),
    '[]', jsonb_build_object('pocket', CASE WHEN net > 0 THEN '18' ELSE '17' END,
      'seats', jsonb_build_array(jsonb_build_object('seat', 1,
        'bets', jsonb_build_object('even', wagered), 'netCents', net))));
$$;
SELECT pg_temp.move(:'eve', 'wallet', 'signup', 'grant', 100000, 0);
SELECT pg_temp.move(:'eve', 'roulette', :'eve_session', 'buyIn', -100000, 0);
SELECT pg_temp.eve_round(:'eve_instance', :'wheel_rules', :'eve', :'eve_session', 5, 100000, -100000);
SELECT pg_temp.move(:'eve', 'roulette', :'eve_session', 'cashOut', 0, 0);
SELECT pg_temp.move(:'eve', 'wallet', 'dddddddd-0000-4000-8000-000000000003', 'marker', 100000, 100000);
SELECT pg_temp.move(:'eve', 'roulette', :'eve_second', 'buyIn', -100000, 0);
SELECT pg_temp.eve_round(:'eve_instance', :'wheel_rules', :'eve', :'eve_second', 15, 50000, 50000);
SELECT pg_temp.move(:'eve', 'wallet', 'save-debt', 'grant', 0, -100000);
SELECT pg_temp.eve_round(:'eve_instance', :'wheel_rules', :'eve', :'eve_second', 25, 100000, 100000);
SELECT pg_temp.eve_round(:'eve_instance', :'wheel_rules', :'eve', :'eve_second', 35, 200000, -200000);
SELECT pg_temp.move(:'eve', 'roulette', :'eve_second', 'cashOut', 50000, 0);
SELECT pg_temp.move(:'eve', 'wallet', 'save-top-up', 'grant', 50000, 0);

-- The parameters that are the same whoever is asked about.
\set after_ledger_id 0
\set before_ended_at infinity
\set before_round_id 0
\set before_seat 0
\set min_hands 1
\set min_rounds 2
\set period_start yesterday
\set period_end tomorrow
\set table_code R7K2PQM
\set new_player_id :dan
\set new_table_session_id dddddddd-0000-4000-8000-000000000003
\set seated_player_id :cat
\set seated_table_code R7K2PQM
\set seated_table_session_id :cat_session
\set cash_out_cents 100000
\set marker_key dddddddd-0000-4000-8000-000000000004
\set utc_day 2026-12-26
\set ip 192.0.2.1
\set request_key dddddddd-0000-4000-8000-000000000005
\set deployment here
\set lobby_code K7M2QX
\set new_lobby_code HK45MN
\set lobby_table_name K7M2QX-roulette-1
\set lobby_table_game roulette
\set lobby_table_number 1
\set is_listed true
