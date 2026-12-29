-- What the schema has to answer, from Admin 2 (#119), Leaderboards (#21),
-- Trophy shelf (#128), a wallet audit, and what the Worker asks all day.
-- A word such as :'player_id' is a parameter. tests/run.sh runs all of them on a
-- few made-up rows and checks every answer.


-- ADMIN 2 (#119) ---------------------------------------------------------------

-- name: player_by_id
-- When a player joined, their email if they have one, their wallet, and every table with money of theirs.
SELECT "user"."id", "user"."createdAt" AS joined_at,
  CASE WHEN "user"."isAnonymous" THEN NULL ELSE "user"."email" END AS email,
  coalesce("user"."username", "user"."name") AS name,
  wallets.balance_cents, wallets.debt_cents,
  ARRAY(
    SELECT table_code FROM open_sittings
    WHERE open_sittings.user_id = "user"."id"
  ) AS seated_at
FROM "user"
LEFT JOIN wallets ON wallets.user_id = "user"."id"
WHERE "user"."id" = :'player_id';

-- name: player_by_email
-- The id of the player with an email, for the query above. Emails are stored in lowercase.
SELECT "id" FROM "user" WHERE "email" = lower(:'email');

-- name: player_ledger
-- Where a player's credits went, oldest first, with the wallet after each row. The next page starts after the last id.
SELECT id, created_at, kind, table_code, ref,
  balance_change_cents, debt_change_cents, balance_after_cents, debt_after_cents
FROM ledger
WHERE user_id = :'player_id' AND id > :after_ledger_id
ORDER BY id
LIMIT 50;

-- name: player_rounds
-- A player's rounds, newest first. The next page starts before the last row's time, id and seat, and the first before 'infinity'. A player can have two seats in one round.
SELECT round_players.round_id, round_players.ended_at, tables.game,
  tables.code, rounds.outcome, round_players.seat,
  round_players.wagered_cents, round_players.net_cents
FROM round_players
JOIN rounds ON rounds.id = round_players.round_id
JOIN tables ON tables.id = rounds.table_id
WHERE round_players.user_id = :'player_id'
  AND (round_players.ended_at, round_players.round_id, round_players.seat)
    < (:'before_ended_at', :before_round_id, :before_seat)
ORDER BY round_players.ended_at DESC, round_players.round_id DESC,
  round_players.seat DESC
LIMIT 50;

-- name: full_round
-- One whole round: its table, its rules, and every card or chip.
SELECT rounds.id, rounds.ended_at, tables.code, tables.instance_id, rounds.seq,
  tables.game, tables.rules, rounds.outcome, rounds.shoe_cards_left,
  rounds.hi_lo_count, round_details.summary
FROM rounds
JOIN tables ON tables.id = rounds.table_id
LEFT JOIN round_details ON round_details.round_id = rounds.id
WHERE rounds.id = :round_id;

-- name: full_round_players
-- Who was in that round, and what each came away with.
SELECT round_players.seat, round_players.user_id,
  coalesce("user"."username", "user"."name") AS name,
  round_players.wagered_cents, round_players.net_cents
FROM round_players
JOIN "user" ON "user"."id" = round_players.user_id
WHERE round_players.round_id = :round_id
ORDER BY round_players.seat;

-- name: full_round_hands
-- Each blackjack hand of that round, with the player's moves beside the best ones.
SELECT seat, hand, bet_cents, net_cents, result, is_doubled, is_natural,
  moves, best_moves
FROM blackjack_hands
WHERE round_id = :round_id
ORDER BY seat, hand;

-- name: numbers_at_a_table
-- How often each number has come up at one roulette table, over its whole life.
SELECT outcome, count(*) AS rounds
FROM rounds
WHERE table_id = :table_id
GROUP BY outcome
ORDER BY rounds DESC, outcome;

-- name: dealer_at_a_table
-- How often the dealer has bust and had blackjack at one table, over its whole life.
SELECT count(*) AS rounds,
  count(*) FILTER (WHERE outcome = 'bust') AS busts,
  count(*) FILTER (WHERE outcome = 'blackjack') AS blackjacks
FROM rounds
WHERE table_id = :table_id;


-- WALLET AUDIT -----------------------------------------------------------------

-- name: wallet_against_ledger
-- Whether a wallet is the sum of its ledger, and how many rows have stored totals that aren't the running sums. It should be 0.
WITH running AS (
  SELECT balance_after_cents, debt_after_cents,
    sum(balance_change_cents) OVER (ORDER BY id)::bigint AS balance_sum_cents,
    sum(debt_change_cents) OVER (ORDER BY id)::bigint AS debt_sum_cents
  FROM ledger
  WHERE user_id = :'player_id'
), totals AS (
  SELECT count(*) FILTER (
      WHERE balance_after_cents <> balance_sum_cents
        OR debt_after_cents <> debt_sum_cents
    ) AS wrong_rows
  FROM running
), sums AS (
  SELECT sum(balance_change_cents)::bigint AS balance_cents,
    sum(debt_change_cents)::bigint AS debt_cents
  FROM ledger
  WHERE user_id = :'player_id'
)
SELECT wallets.balance_cents = sums.balance_cents
    AND wallets.debt_cents = sums.debt_cents AS wallet_is_the_sum,
  totals.wrong_rows
FROM wallets, totals, sums
WHERE wallets.user_id = :'player_id';

-- name: sitting_audit
-- Buy-in + markers at the seat + round nets = what was paid out, for each sitting. A sitting that's over should leave 0 unexplained. One still open shows what's at the seat.
WITH sittings AS (
  SELECT table_code, ref, min(id) AS first_id,
    min(created_at) AS started_at,
    coalesce(-sum(balance_change_cents) FILTER (WHERE kind = 'buyIn')::bigint, 0)
      AS buy_in_cents,
    coalesce(sum(balance_change_cents) FILTER (WHERE kind <> 'buyIn')::bigint, 0)
      AS paid_out_cents,
    bool_or(kind IN ('refund', 'cashOut')) AS is_over
  FROM ledger
  WHERE user_id = :'player_id' AND table_code <> 'wallet'
  GROUP BY table_code, ref
), markers AS (
  SELECT sitting_ref::text AS ref, sum(debt_change_cents)::bigint AS cents
  FROM ledger
  WHERE user_id = :'player_id' AND sitting_ref IS NOT NULL
  GROUP BY sitting_ref
), nets AS (
  SELECT sitting_ref::text AS ref, count(*) AS rounds, sum(net_cents)::bigint AS cents
  FROM round_players
  WHERE user_id = :'player_id'
  GROUP BY sitting_ref
)
SELECT sittings.table_code, sittings.ref, sittings.started_at,
  sittings.is_over, coalesce(nets.rounds, 0) AS rounds,
  sittings.buy_in_cents,
  coalesce(markers.cents, 0) AS marker_cents,
  coalesce(nets.cents, 0) AS net_cents,
  sittings.paid_out_cents,
  sittings.buy_in_cents + coalesce(markers.cents, 0) + coalesce(nets.cents, 0)
    - sittings.paid_out_cents AS unexplained_cents
FROM sittings
LEFT JOIN markers ON markers.ref = sittings.ref
LEFT JOIN nets ON nets.ref = sittings.ref
ORDER BY sittings.first_id;


-- LEADERBOARDS (#21) -------------------------------------------------------------

-- name: best_worth_board
-- Players by the most they've ever had in their wallet after debt, which is also the best peak of any of their runs.
SELECT user_id, max(balance_after_cents - debt_after_cents) AS best_worth_cents
FROM ledger
GROUP BY user_id
ORDER BY best_worth_cents DESC, user_id
LIMIT 50;

-- name: player_runs
-- One player's runs, each from fresh credits to the next bankruptcy, with the best balance after debt in each.
WITH numbered AS (
  SELECT id, created_at, balance_after_cents - debt_after_cents AS worth_cents,
    count(*) FILTER (WHERE kind = 'bankruptcy') OVER (ORDER BY id) AS run
  FROM ledger
  WHERE user_id = :'player_id'
)
SELECT run, min(created_at) AS started_at, max(worth_cents) AS best_worth_cents
FROM numbered
GROUP BY run
ORDER BY best_worth_cents DESC, run;

-- name: peak_worth_at_a_table
-- The same peak counted after every round, so it finds one the player lost again before they left. Of what else can move mid-sitting, only a grant changes it, such as the one that clears the debt when an account is saved. A marker adds chips and debt alike.
WITH grants AS MATERIALIZED (
  SELECT id, created_at, balance_change_cents - debt_change_cents AS worth_cents
  FROM ledger
  WHERE user_id = :'player_id' AND kind = 'grant'
)
SELECT max(peak_cents) AS peak_worth_cents
FROM (
  SELECT -buy_ins.balance_change_cents - buy_ins.debt_after_cents
    + sum(round_players.net_cents) OVER (
        PARTITION BY round_players.sitting_ref
        ORDER BY round_players.ended_at, round_players.round_id
      )::bigint
    + coalesce((
        SELECT sum(worth_cents)::bigint FROM grants
        WHERE grants.id > buy_ins.id
          AND grants.created_at < round_players.ended_at
      ), 0) AS peak_cents
  FROM ledger AS buy_ins
  JOIN round_players
    ON round_players.user_id = buy_ins.user_id
    AND round_players.sitting_ref::text = buy_ins.ref
  WHERE buy_ins.user_id = :'player_id' AND buy_ins.kind = 'buyIn'
) AS after_each_round;

-- name: strategy_accuracy_board
-- How often each player picked basic strategy's move, for those with enough hands.
SELECT user_id, count(*) AS hands, sum(length(moves)) AS decisions,
  round(sum(matches) / sum(length(moves)), 3) AS accuracy
FROM blackjack_hands
JOIN round_players USING (round_id, seat)
CROSS JOIN LATERAL (
  SELECT count(*) AS matches FROM generate_series(1, length(moves)) AS place
  WHERE substr(moves, place, 1) = substr(best_moves, place, 1)
) AS same
WHERE moves <> ''
GROUP BY user_id
HAVING count(*) >= :min_hands
ORDER BY accuracy DESC, decisions DESC
LIMIT 50;

-- name: bets_follow_count_board
-- How closely each player's first bets rise with the true count: 1 is a perfect match, 0 none. Cards are what's left in the shoe as bets locked.
SELECT user_id, count(*) AS rounds,
  round(corr(
    first_hands.bet_cents / CASE WHEN first_hands.is_doubled THEN 2 ELSE 1 END,
    rounds.hi_lo_count / (rounds.shoe_cards_left / 52.0)
  )::numeric, 3) AS match
FROM (
  SELECT DISTINCT ON (round_id, seat) round_id, seat, bet_cents, is_doubled
  FROM blackjack_hands
  ORDER BY round_id, seat, hand
) AS first_hands
JOIN round_players USING (round_id, seat)
JOIN rounds ON rounds.id = round_id
WHERE rounds.shoe_cards_left > 0
GROUP BY user_id
HAVING count(*) >= :min_rounds
ORDER BY match DESC NULLS LAST, user_id
LIMIT 50;

-- name: insurance_by_count
-- A player's answers to insurance at each true count, which should be taken from 3 up. It's the count once the cards are dealt, so this one reads round_details.
WITH answers AS (
  SELECT round_id, left(moves, 1) = 'I' AS is_taken,
    rounds.hi_lo_count, rounds.shoe_cards_left, round_details.summary
  FROM round_players
  JOIN blackjack_hands USING (round_id, seat)
  JOIN rounds ON rounds.id = round_id
  JOIN round_details USING (round_id)
  WHERE round_players.user_id = :'player_id'
    AND left(moves, 1) IN ('I', 'N') AND NOT is_natural
), counted AS (
  SELECT answers.is_taken,
    (answers.hi_lo_count + dealt.count_change)
      / (nullif(answers.shoe_cards_left - dealt.cards, 0) / 52.0) AS true_count
  FROM answers
  CROSS JOIN LATERAL (
    -- Everyone's first two cards, and the dealer's ace, which counts -1. The
    -- first two of a pair that was split are now the first in two hands.
    SELECT count(*) + 1 AS cards,
      sum(CASE
        WHEN right(card, 1) IN ('2', '3', '4', '5', '6') THEN 1
        WHEN right(card, 1) IN ('7', '8', '9') THEN 0
        ELSE -1
      END) - 1 AS count_change
    FROM (
      SELECT hand -> 'cards' AS cards,
        count(*) OVER (PARTITION BY hand -> 'seat') AS seat_hands,
        row_number() OVER (
          PARTITION BY hand -> 'seat' ORDER BY (hand ->> 'hand')::int
        ) AS place
      FROM jsonb_array_elements(answers.summary -> 'hands') AS hand
    ) AS hands
    CROSS JOIN LATERAL jsonb_array_elements_text(hands.cards)
      WITH ORDINALITY AS card_list (card, card_place)
    WHERE CASE WHEN seat_hands = 1 THEN card_place <= 2
      ELSE card_place = 1 AND place <= 2 END
  ) AS dealt
)
SELECT floor(true_count)::bigint AS true_count,
  count(*) FILTER (WHERE is_taken) AS taken,
  count(*) FILTER (WHERE NOT is_taken) AS declined
FROM counted
GROUP BY floor(true_count)
ORDER BY floor(true_count);

-- name: net_in_period_board
-- What each player won or lost in a week or a month. The nearest to seasons there is, since it counts all play and not a stake of its own.
SELECT user_id, count(*) AS rounds, sum(net_cents)::bigint AS net_cents
FROM round_players
WHERE ended_at >= :'period_start' AND ended_at < :'period_end'
GROUP BY user_id
ORDER BY net_cents DESC, user_id
LIMIT 50;

-- name: hands_before_refill
-- The most hands a player has made one lot of credits last, before a marker or a bankruptcy.
WITH refills AS (
  SELECT created_at AS from_time,
    lead(created_at, 1, 'infinity') OVER (ORDER BY id) AS to_time
  FROM ledger
  WHERE user_id = :'player_id'
    AND (kind IN ('marker', 'bankruptcy') OR ref = 'signup')
)
SELECT max(hands) AS most_hands
FROM (
  SELECT count(blackjack_hands.hand) AS hands
  FROM refills
  LEFT JOIN round_players
    ON round_players.user_id = :'player_id'
    AND round_players.ended_at >= refills.from_time
    AND round_players.ended_at < refills.to_time
  LEFT JOIN blackjack_hands
    ON blackjack_hands.round_id = round_players.round_id
    AND blackjack_hands.seat = round_players.seat
  GROUP BY refills.from_time
) AS lots;

-- name: sitting_net
-- What a player has won or lost in one sitting. The time only narrows what's read, with an hour to spare since the table and the database have a clock each.
SELECT count(*) AS rounds, coalesce(sum(round_players.net_cents)::bigint, 0) AS net_cents
FROM ledger AS buy_ins
JOIN round_players
  ON round_players.user_id = buy_ins.user_id
  AND round_players.sitting_ref::text = buy_ins.ref
  AND round_players.ended_at >= buy_ins.created_at - interval '1 hour'
WHERE buy_ins.user_id = :'player_id' AND buy_ins.table_code = :'sitting_table_code'
  AND buy_ins.ref = :'sitting_ref' AND buy_ins.kind = 'buyIn';

-- name: table_session_board
-- The same for everyone sitting at a table now.
SELECT open_sittings.user_id, count(round_players.round_id) AS rounds,
  coalesce(sum(round_players.net_cents)::bigint, 0) AS net_cents
FROM open_sittings
JOIN ledger AS buy_ins
  ON buy_ins.user_id = open_sittings.user_id
  AND buy_ins.table_code = open_sittings.table_code
  AND buy_ins.ref = open_sittings.ref AND buy_ins.kind = 'buyIn'
LEFT JOIN round_players
  ON round_players.user_id = open_sittings.user_id
  AND round_players.sitting_ref::text = open_sittings.ref
  AND round_players.ended_at >= buy_ins.created_at - interval '1 hour'
WHERE open_sittings.table_code = :'table_code'
GROUP BY open_sittings.user_id
ORDER BY net_cents DESC, open_sittings.user_id;


-- TROPHY SHELF (#128) ------------------------------------------------------------

-- name: hand_numbers
-- Hands played, blackjacks, and the biggest win on a hand.
SELECT count(*) AS hands, count(*) FILTER (WHERE is_natural) AS blackjacks,
  greatest(max(blackjack_hands.net_cents), 0) AS biggest_win_cents
FROM round_players
JOIN blackjack_hands USING (round_id, seat)
WHERE round_players.user_id = :'player_id';

-- name: longest_winning_streak
-- The most hands won in a row. A push neither adds to a streak nor ends it.
WITH decided AS (
  SELECT blackjack_hands.net_cents > 0 AS is_won,
    row_number() OVER (ORDER BY ended_at, round_id, hand)
      - row_number() OVER (
          PARTITION BY blackjack_hands.net_cents > 0
          ORDER BY ended_at, round_id, hand
        ) AS streak
  FROM round_players
  JOIN blackjack_hands USING (round_id, seat)
  WHERE round_players.user_id = :'player_id' AND blackjack_hands.net_cents <> 0
)
SELECT coalesce(max(hands), 0) AS longest_streak
FROM (
  SELECT count(*) AS hands FROM decided WHERE is_won GROUP BY streak
) AS streaks;

-- name: best_run_of_perfect_hands
-- The most hands in a row where every decision was basic strategy's. A hand with nothing to decide neither adds nor ends it.
WITH played AS (
  SELECT moves = best_moves AS is_perfect,
    row_number() OVER (ORDER BY ended_at, round_id, hand)
      - row_number() OVER (
          PARTITION BY moves = best_moves ORDER BY ended_at, round_id, hand
        ) AS run
  FROM round_players
  JOIN blackjack_hands USING (round_id, seat)
  WHERE round_players.user_id = :'player_id' AND moves <> ''
)
SELECT coalesce(max(hands), 0) AS best_run
FROM (
  SELECT count(*) AS hands FROM played WHERE is_perfect GROUP BY run
) AS runs;

-- name: best_comeback
-- The furthest a player's balance after debt has climbed after one marker or bankruptcy, before the next.
WITH worths AS (
  SELECT id,
    -- A marker lent at a seat puts its chips there, and not in the wallet.
    balance_after_cents - debt_after_cents
      + CASE WHEN sitting_ref IS NULL THEN 0 ELSE debt_change_cents END
      AS worth_cents,
    count(*) FILTER (WHERE kind IN ('marker', 'bankruptcy'))
      OVER (ORDER BY id) AS refill
  FROM ledger
  WHERE user_id = :'player_id'
)
SELECT coalesce(max(climb_cents), 0) AS best_climb_cents
FROM (
  SELECT max(worth_cents) - (array_agg(worth_cents ORDER BY id))[1]
    AS climb_cents
  FROM worths
  WHERE refill > 0
  GROUP BY refill
) AS climbs;

-- name: splits_that_all_won
-- Rounds where the player split and every hand won, most hands first.
SELECT round_id, count(*) AS hands, sum(blackjack_hands.net_cents)::bigint AS net_cents
FROM round_players
JOIN blackjack_hands USING (round_id, seat)
WHERE round_players.user_id = :'player_id'
GROUP BY round_id, seat
HAVING count(*) > 1 AND bool_and(blackjack_hands.net_cents > 0)
ORDER BY hands DESC, round_id;

-- name: five_card_21s
-- Hands of five cards or more that came to 21. Reads round_details for the cards.
SELECT round_id, hand, hand_details -> 'cards' AS cards
FROM round_players
JOIN blackjack_hands USING (round_id, seat)
JOIN round_details USING (round_id)
CROSS JOIN LATERAL jsonb_array_elements(summary -> 'hands') AS hand_details
CROSS JOIN LATERAL (
  SELECT sum(CASE right(card, 1)
      WHEN 'A' THEN 1 WHEN 'T' THEN 10 WHEN 'J' THEN 10 WHEN 'Q' THEN 10
      WHEN 'K' THEN 10 ELSE right(card, 1)::int
    END) AS hard_total,
    bool_or(right(card, 1) = 'A') AS has_ace
  FROM jsonb_array_elements_text(hand_details -> 'cards') AS card
) AS totals
WHERE round_players.user_id = :'player_id'
  AND (hand_details ->> 'hand')::int = hand
  AND jsonb_array_length(hand_details -> 'cards') >= 5
  AND (hard_total = 21 OR (has_ace AND hard_total = 11))
ORDER BY round_id, hand;

-- name: suited_blackjacks
-- Which suits a player has had a blackjack in, both cards alike. Reads round_details for the cards.
SELECT DISTINCT left(hand_details -> 'cards' ->> 0, 1) AS suit
FROM round_players
JOIN blackjack_hands USING (round_id, seat)
JOIN round_details USING (round_id)
CROSS JOIN LATERAL jsonb_array_elements(summary -> 'hands') AS hand_details
WHERE round_players.user_id = :'player_id' AND is_natural
  AND (hand_details ->> 'hand')::int = hand
  AND left(hand_details -> 'cards' ->> 0, 1)
    = left(hand_details -> 'cards' ->> 1, 1)
ORDER BY suit;

-- name: seats_won_from
-- Which seats a player has won a round from, in each game.
SELECT tables.game, array_agg(DISTINCT round_players.seat) AS seats
FROM round_players
JOIN rounds ON rounds.id = round_players.round_id
JOIN tables ON tables.id = rounds.table_id
WHERE round_players.user_id = :'player_id' AND round_players.net_cents > 0
GROUP BY tables.game
ORDER BY tables.game;

-- name: last_credits_doubled
-- Rounds where a won double took the last of what the player had at the table.
WITH chips AS (
  SELECT ref AS sitting, '-infinity'::timestamptz AS at,
    NULL::bigint AS round_id, NULL::smallint AS seat,
    NULL::bigint AS wagered_cents, -balance_change_cents AS change_cents
  FROM ledger
  WHERE user_id = :'player_id' AND kind = 'buyIn'
  UNION ALL
  SELECT sitting_ref::text, created_at, NULL, NULL, NULL, debt_change_cents
  FROM ledger
  WHERE user_id = :'player_id' AND sitting_ref IS NOT NULL
  UNION ALL
  SELECT sitting_ref::text, ended_at, round_id, seat, wagered_cents, net_cents
  FROM round_players
  WHERE user_id = :'player_id'
), played AS (
  SELECT round_id, seat, wagered_cents,
    sum(change_cents) OVER (
      PARTITION BY sitting ORDER BY at, round_id
      ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
    )::bigint AS had_cents
  FROM chips
)
SELECT played.round_id, played.wagered_cents
FROM played
WHERE played.wagered_cents = played.had_cents
  AND EXISTS (
    SELECT FROM blackjack_hands
    WHERE blackjack_hands.round_id = played.round_id
      AND blackjack_hands.seat = played.seat
      AND is_doubled AND net_cents > 0
  )
ORDER BY played.round_id;


-- WHAT THE WORKER RUNS TODAY -----------------------------------------------------
-- 100 is the engine's BROKE_BELOW_CENTS, and 100000 MARKER_CENTS,
-- STARTING_GRANT_CENTS and the Worker's SAVED_BALANCE_CENTS. The functions are in
-- migrations/0002_money_functions.sql. repay_debt, declare_bankruptcy and
-- saved_grants are there too, and called the same way. The two that count
-- guesses and emails are in migrations/0003_account_functions.sql, with those that
-- set a password, and their limits are the Worker's. create_table is in
-- migrations/0004_table_functions.sql, and create_lobby and the two that place a
-- player in a lobby and close one are in migrations/0006_hosted_lobbies.sql. Their
-- limits are the Worker's too.

-- name: open_wallet
-- Gives a new player their wallet and the starting grant, once.
INSERT INTO ledger
  (user_id, table_code, ref, kind, balance_change_cents, debt_change_cents)
VALUES (:'new_player_id', 'wallet', 'signup', 'grant', 100000, 0);

-- name: buy_in
-- Takes the whole wallet to a table, unless the player has a sitting open or this one was refunded. It says how much it was, on a repeat too, or null.
SELECT buy_in(:'new_player_id', :'table_code', :'new_sitting_ref') AS taken_cents;

-- name: read_wallet
-- A player's wallet, whether they went bankrupt today, and the table with their money. A seat they're in comes before a hand they left.
SELECT wallets.balance_cents, wallets.debt_cents,
  EXISTS (
    SELECT FROM ledger
    WHERE ledger.user_id = wallets.user_id AND ledger.table_code = 'wallet'
      AND ledger.ref = :'utc_day' AND ledger.kind = 'bankruptcy'
  ) AS is_bankrupt_today,
  open_sittings.table_code
FROM wallets
LEFT JOIN open_sittings ON open_sittings.user_id = wallets.user_id
WHERE wallets.user_id = :'new_player_id'
ORDER BY
  EXISTS (
    SELECT FROM ledger
    WHERE ledger.user_id = open_sittings.user_id
      AND ledger.table_code = open_sittings.table_code
      AND ledger.ref = open_sittings.ref AND ledger.kind = 'earlyCashOut'
  ),
  (
    SELECT id FROM ledger
    WHERE ledger.user_id = open_sittings.user_id
      AND ledger.table_code = open_sittings.table_code
      AND ledger.ref = open_sittings.ref AND ledger.kind = 'buyIn'
  )
LIMIT 1;

-- name: refund
-- Gives a buy-in back. With none to give back it still leaves a row, which keeps out one that arrives late. A player who saved their account is then topped up, once, if no table has money of theirs.
SELECT refund(:'new_player_id', :'table_code', :'new_sitting_ref', 100000);

-- name: cash_out
-- Pays a player what they leave a table with, and ends the sitting, with the same top-up after it. Early cash-outs and markers lent at a seat go in the same way, and one call takes many players' entries.
SELECT record_entries(jsonb_build_array(jsonb_build_object(
  'kind', 'cashOut', 'userId', :'seated_player_id',
  'tableCode', :'seated_table_code', 'ref', :'seated_sitting_ref',
  'balanceChangeCents', :cash_out_cents, 'debtChangeCents', 0)), 100000);

-- name: take_marker
-- Lends a marker, only to a player who is broke with no money at a table. Either way it says what the wallet has, and which sitting has their money.
SELECT * FROM take_marker(:'new_player_id', :'marker_key', :'utc_day', 100, 100000);

-- name: player_names
-- What others see some players as.
SELECT "id", coalesce("username", "name") AS name FROM "user"
WHERE "id" = ANY (ARRAY[:'player_id', :'new_player_id']::uuid[])
ORDER BY name;

-- name: visit_table
-- Notes that a player is on their way to a live table, which keeps the cleanup off it. False when there's no such table.
WITH visited AS (
  UPDATE live_tables SET last_visit_at = now()
  WHERE code = :'table_code' RETURNING code
), noted AS (
  INSERT INTO table_visits (user_id, code)
  SELECT :'new_player_id', code FROM visited
  ON CONFLICT DO NOTHING
)
SELECT EXISTS (SELECT FROM visited) AS is_there;

-- name: visited_tables
-- Every live table a player may have a page open at.
SELECT code FROM table_visits WHERE user_id = :'new_player_id';

-- name: save_seats_taken
-- Tells the lobby how many are seated.
UPDATE live_tables SET seats_taken = 1 WHERE code = :'table_code';

-- name: lobby
-- The live tables with someone seated, fullest first. Past the limit the fullest are left out, since a full one can't be joined.
SELECT code, name, seats_taken FROM (
  SELECT code, name, seats_taken, created_at FROM live_tables
  WHERE seats_taken > 0
  ORDER BY seats_taken, created_at DESC, code
  LIMIT 50
) AS emptiest
ORDER BY seats_taken DESC, created_at DESC, code;

-- name: create_table
-- Makes a table, or says it's a repeat, past a limit, or that its code is taken. Tables made over a day ago that nobody opened are cleared out first, since they have no object to do it.
SELECT * FROM create_table(:'new_table_code', :'player_id', :'ip', :'request_key',
  'Night owls', now(), 10, 20);

-- name: remove_table
-- Takes a table out once it's been empty a day, unless someone has visited since it emptied. Its visits go with it.
DELETE FROM live_tables
WHERE code = :'table_code' AND last_visit_at <= now() - interval '1 day';

-- name: create_lobby
-- Makes a hosted lobby, or says its host is a guest, it's a repeat, past a limit, or that its code is taken.
SELECT * FROM create_lobby(:'deployment', :'new_lobby_code', :'player_id', :'ip',
  :'request_key', 'Night owls', '{blackjack,blackjack,roulette}', 24, now(), 10, 20);

-- name: place_in_lobby
-- Picks a lobby for a player, or opens one, and opens another when free seats run low. A lobby with 24 people gets only those with money there, as a hosted one always does, and under 5 free seats are too few. One that has said nothing and been sent nobody for 15 minutes is taken away, or a day after that when it's hosted. It says which tables a hosted one has.
SELECT * FROM place_in_lobby(:'deployment', :'new_player_id', NULL, '{}',
  :'lobby_code', 10, 24, 5, now() - interval '15 minutes', now());

-- name: visit_lobby
-- Notes that a player is on their way to the lobby they asked for, which keeps it open, and says whether they have money at one of its tables. No row means there's no such lobby.
WITH visited AS (
  UPDATE lobbies SET last_visit_at = now()
  WHERE deployment = :'deployment' AND code = :'lobby_code'
  RETURNING code, games
), noted AS (
  INSERT INTO lobby_visits (user_id, object_name, lobby_code)
  SELECT :'new_player_id', code, code FROM visited
  ON CONFLICT DO NOTHING
)
SELECT code, games, EXISTS (
  SELECT FROM open_sittings
  WHERE user_id = :'new_player_id' AND starts_with(table_code, visited.code || '-')
) AS has_seat
FROM visited;

-- name: report_lobby
-- Has a lobby's own count of its people and free seats replace what's there. No row means the lobby is gone.
UPDATE lobbies SET people = 1, free_seats = 9, reported_at = now()
WHERE deployment = :'deployment' AND code = :'lobby_code';

-- name: visit_lobby_table
-- Notes that a player is on their way to a lobby's table, which keeps the lobby open. A table that's out of the config, or that a hosted lobby doesn't have, is only for a player with money at it.
WITH visited AS (
  UPDATE lobbies SET last_visit_at = now()
  WHERE deployment = :'deployment' AND code = :'lobby_code'
    AND (
      CASE WHEN games IS NULL THEN :'is_listed'::boolean
        ELSE cardinality(array_positions(games, :'lobby_table_game'::text))
          >= :lobby_table_number END
      OR EXISTS (
        SELECT FROM open_sittings
        WHERE user_id = :'new_player_id' AND table_code = :'lobby_table_name'
      )
    )
  RETURNING code
), noted AS (
  INSERT INTO lobby_visits (user_id, object_name, lobby_code)
  SELECT :'new_player_id', :'lobby_table_name', code FROM visited
  ON CONFLICT DO NOTHING
)
SELECT EXISTS (SELECT FROM visited) AS is_there;

-- name: list_lobbies
-- The public lobbies and the hosted ones with someone in them, those with room first. 30 people fill one. A hosted one that has said nothing for 15 minutes is left out, since its count can be of people who never got there. Asked for a code, it gives that lobby alone, empty or not.
SELECT code, name, games, people, free_seats, people >= 30 AS is_full
FROM lobbies
WHERE deployment = :'deployment' AND (
  host_id IS NULL
  OR (people > 0 AND reported_at >= now() - interval '15 minutes')
)
ORDER BY people >= 30, people DESC, opened_at DESC, code
LIMIT 50;

-- name: visited_lobbies
-- Every lobby a player may be in, or be shown in as seated.
SELECT DISTINCT code
FROM lobby_visits JOIN lobbies ON code = lobby_code
WHERE deployment = :'deployment' AND user_id = :'new_player_id';

-- name: visited_lobby_tables
-- Every lobby table a player may have a page open at.
SELECT object_name AS name
FROM lobby_visits JOIN lobbies ON code = lobby_code
WHERE deployment = :'deployment' AND user_id = :'new_player_id'
  AND object_name <> lobby_code;

-- name: close_lobby
-- Closes a lobby that's been empty two minutes, unless someone has been sent there since or the others have too few free seats. A hosted one gets a day, and closes whatever the others have.
SELECT close_lobby(:'deployment', :'lobby_code',
  now() - CASE WHEN host_id IS NULL THEN interval '2 minutes'
    ELSE interval '24 hours' END,
  24, 5) AS is_closed
FROM lobbies WHERE deployment = :'deployment' AND code = :'lobby_code';

-- name: reserve_guess
-- Counts a guess at a password before it's checked, after the old ones are cleared out. False when there have been too many.
SELECT reserve_guess(:'email', :'ip', now(), 900, 5, 20, 20) AS is_counted;

-- name: reserve_email
-- Counts an email before it's sent, or says which kind of limit it's past.
SELECT reserve_email(:'email', :'ip', now(), 5, 10, 20, 500) AS reservation;


-- WHAT THE SCHEMA CAN'T ANSWER -----------------------------------------------------
--
-- Daily seeded shoe (#21): played alone at a table in the browser, which sends
--   nothing to the server. It needs a table for each day's seed and results.
-- Seasons with a stake of their own (#21): the wallet and ledger hold one
--   balance per player. It needs a season's own wallet, or a season on both.
-- Strategy accuracy without the hands played with the strategy panel open (#21):
--   whether it was open isn't recorded, by decision.
-- What else a player could have done: best_moves has the best move allowed, and
--   not the others.
-- Which hands the timer stood: they have an S for it, the same as a hand the
--   player stood.
-- Insurance by count, five-card 21s and suited blackjacks for a round whose
--   details have moved to R2. They'd have to be counted first.
-- What was bet at roulette, by number or kind of bet: only in round_details,
--   since there's no row for each chip. The number that came up is in rounds.
-- Rounds a table dropped after failing to save 200 of them. sitting_audit shows
--   the gap as unexplained credits.
-- Tables where no round finished, and who made a table or what it was called
--   once it's gone, since only live_tables has those.
-- Rounds played before this ships: the move to Postgres starts empty.
