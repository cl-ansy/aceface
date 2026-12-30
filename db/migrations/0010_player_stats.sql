-- Net worth and stats: what's ranked and shown for each player, and for each game
-- they play.
--
-- Net worth is balance minus debt with the chips at a table counted in. It moves
-- only with a round's net, a grant or a bankruptcy, since a marker and a
-- repayment change the balance and the debt alike.
--
-- Two triggers write both tables, the ledger's and round_players', each with the
-- player's wallet locked. Every column can be worked out again from ledger and
-- round_players: queries.sql has the fills below as stats_from_history and
-- game_stats_from_history.

-- Until this commits, or a row could land after a fill has read its table and
-- before its trigger is there. wallets and table_sessions change only with the
-- ledger.
LOCK TABLE ledger, round_players IN SHARE MODE;

-- The spare room in each page is for updates, as in wallets.
CREATE TABLE player_stats (
  user_id uuid PRIMARY KEY REFERENCES wallets (user_id),
  -- As of the last row Postgres has. With no table session open it's the wallet's
  -- balance minus its debt.
  net_worth_cents bigint NOT NULL,
  -- The highest net worth has been after a round, or with nothing at a table.
  peak_net_worth_cents bigint NOT NULL,
  -- Null until their first round.
  last_round_at timestamptz
) WITH (fillfactor = 70);

-- For each game a player has played. All of a player's rounds are the sum of these.
CREATE TABLE game_stats (
  user_id uuid NOT NULL REFERENCES wallets (user_id),
  game text NOT NULL,
  -- Once for a round, however many seats the player had in it.
  rounds integer NOT NULL,
  wagered_cents bigint NOT NULL,
  net_cents bigint NOT NULL,
  -- For each seat in a round: ahead, behind or even.
  wins integer NOT NULL,
  losses integer NOT NULL,
  pushes integer NOT NULL,
  -- The most one seat has won in a round, and never under 0.
  biggest_win_cents bigint NOT NULL,
  PRIMARY KEY (user_id, game),
  CONSTRAINT game_stats_game_check CHECK (game IN ('blackjack', 'roulette'))
) WITH (fillfactor = 70);


-- TODAY'S PLAYERS ------------------------------------------------------------
-- tests/run.sh runs both of these again on the tests' own history, so each stays
-- one paragraph.

-- A table session is one run of moves: what the player sat down with, then its
-- rounds and any grant in the order they came. Their running sum is net worth
-- after each.
INSERT INTO player_stats
  (user_id, net_worth_cents, peak_net_worth_cents, last_round_at)
SELECT wallets.user_id,
  -- With no table session open the wallet is all of it.
  coalesce(played.seated_worth_cents,
    wallets.balance_cents - wallets.debt_cents) AS net_worth_cents,
  greatest(played.peak_cents, settled.peak_cents) AS peak_net_worth_cents,
  (
    SELECT max(ended_at) FROM round_players
    WHERE round_players.user_id = wallets.user_id
  ) AS last_round_at
FROM wallets
LEFT JOIN (
  SELECT worths.user_id,
    max(worths.net_worth_cents) FILTER (WHERE table_sessions.closed_at IS NULL)
      AS seated_worth_cents,
    max(worths.peak_cents) AS peak_cents
  FROM (
    SELECT user_id, table_session_id,
      sum(worth_cents)::bigint AS net_worth_cents,
      max(running_cents) FILTER (WHERE round_id IS NOT NULL) AS peak_cents
    FROM (
      SELECT user_id, table_session_id, round_id, worth_cents,
        sum(worth_cents) OVER (
          PARTITION BY user_id, table_session_id
          ORDER BY moved_at, round_id, seat
        )::bigint AS running_cents
      FROM (
        -- What they sat down with.
        SELECT user_id, table_session_id, '-infinity'::timestamptz AS moved_at,
          NULL::bigint AS round_id, NULL::smallint AS seat,
          balance_after_cents - balance_change_cents - debt_after_cents
            AS worth_cents
        FROM ledger
        WHERE kind = 'buyIn'
        UNION ALL
        SELECT user_id, table_session_id, ended_at, round_id, seat, net_cents
        FROM round_players
        UNION ALL
        -- A grant that landed between a buy-in and the end of its session.
        SELECT grants.user_id, table_sessions.id, grants.created_at, NULL, NULL,
          grants.balance_change_cents - grants.debt_change_cents
        FROM ledger AS grants
        JOIN ledger AS buy_ins
          ON buy_ins.user_id = grants.user_id AND buy_ins.kind = 'buyIn'
          AND buy_ins.id < grants.id
        JOIN table_sessions
          ON table_sessions.id = buy_ins.table_session_id
          AND (table_sessions.closed_at IS NULL
            OR grants.created_at < table_sessions.closed_at)
        WHERE grants.kind = 'grant'
      ) AS moves
    ) AS running
    GROUP BY user_id, table_session_id
  ) AS worths
  JOIN table_sessions ON table_sessions.id = worths.table_session_id
  GROUP BY worths.user_id
) AS played ON played.user_id = wallets.user_id
LEFT JOIN LATERAL (
  SELECT max(balance_after_cents - debt_after_cents) AS peak_cents
  FROM ledger
  WHERE ledger.user_id = wallets.user_id
    AND (kind IN ('cashOut', 'refund') OR table_code = 'wallet')
) AS settled ON true;

INSERT INTO game_stats
  (user_id, game, rounds, wagered_cents, net_cents, wins, losses, pushes,
   biggest_win_cents)
SELECT round_players.user_id, tables.game,
  count(DISTINCT round_players.round_id)::integer AS rounds,
  sum(round_players.wagered_cents)::bigint AS wagered_cents,
  sum(round_players.net_cents)::bigint AS net_cents,
  count(*) FILTER (WHERE round_players.net_cents > 0)::integer AS wins,
  count(*) FILTER (WHERE round_players.net_cents < 0)::integer AS losses,
  count(*) FILTER (WHERE round_players.net_cents = 0)::integer AS pushes,
  greatest(max(round_players.net_cents), 0) AS biggest_win_cents
FROM round_players
JOIN rounds ON rounds.id = round_players.round_id
JOIN tables ON tables.id = rounds.table_id
GROUP BY round_players.user_id, tables.game;


-- THE LEDGER'S SIDE ----------------------------------------------------------

-- 0009's, but it keeps net worth too.
CREATE OR REPLACE FUNCTION move_money() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  -- What the buy-in took, for a refund of one that happened.
  taken_cents bigint;
  is_new_wallet boolean := false;
  wallet_worth_cents bigint;
BEGIN
  -- A player's first grant opens their wallet.
  IF NEW.kind = 'grant' THEN
    INSERT INTO public.wallets (user_id) VALUES (NEW.user_id)
    ON CONFLICT DO NOTHING;
    is_new_wallet := FOUND;
  END IF;

  PERFORM FROM public.wallets
  WHERE user_id = NEW.user_id
  FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'player % has no wallet', NEW.user_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  -- A repeat is dropped here and not by ON CONFLICT, which comes after this
  -- trigger and would leave the wallet changed.
  IF EXISTS (
    SELECT FROM public.ledger
    WHERE user_id = NEW.user_id AND table_code = NEW.table_code
      AND ref = NEW.ref AND kind = NEW.kind
  ) THEN
    RETURN NULL;
  END IF;

  -- A caller that locked first gets none of the errors below unless it has a
  -- bug. One that didn't lock may have read the ledger too early.
  -- Failing lets it try again, where a refund of nothing would close the session
  -- with the player's money in it.
  IF NEW.kind = 'buyIn' AND EXISTS (
    SELECT FROM public.ledger
    WHERE user_id = NEW.user_id AND table_code = NEW.table_code
      AND ref = NEW.ref AND kind = 'refund'
  ) THEN
    RAISE EXCEPTION 'buy-in % is already refunded', NEW.ref
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.kind = 'refund' THEN
    SELECT -balance_change_cents INTO taken_cents
    FROM public.ledger
    WHERE user_id = NEW.user_id AND table_code = NEW.table_code
      AND ref = NEW.ref AND kind = 'buyIn';
    IF NEW.balance_change_cents <> coalesce(taken_cents, 0) THEN
      RAISE EXCEPTION 'refund % is not what its buy-in took', NEW.ref
        USING ERRCODE = 'check_violation';
    END IF;

    -- An early cash-out leaves the session open, for the cash-out after it.
    IF EXISTS (
      SELECT FROM public.ledger
      WHERE user_id = NEW.user_id AND table_code = NEW.table_code
        AND ref = NEW.ref AND kind = 'earlyCashOut'
    ) THEN
      RAISE EXCEPTION 'refund % comes after an early cash-out', NEW.ref
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- Money comes back only from an open table session. A refund with no buy-in
  -- gives nothing, and stays to keep out one that arrives late.
  IF (NEW.kind IN ('earlyCashOut', 'cashOut') OR taken_cents IS NOT NULL)
    AND NOT EXISTS (
      SELECT FROM public.table_sessions
      WHERE id = NEW.ref::uuid AND user_id = NEW.user_id
        AND table_code = NEW.table_code AND closed_at IS NULL
    )
  THEN
    RAISE EXCEPTION 'table session % is not open', NEW.ref
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.wallets
  SET balance_cents = balance_cents + NEW.balance_change_cents,
      debt_cents = debt_cents + NEW.debt_change_cents
  WHERE user_id = NEW.user_id
  RETURNING balance_cents, debt_cents
  INTO NEW.balance_after_cents, NEW.debt_after_cents;

  -- The row already has an id, drawn before the wait for the lock.
  NEW.id := nextval('public.ledger_id_seq');
  NEW.created_at := clock_timestamp();

  -- A refund with no buy-in belongs to no session.
  IF NEW.kind IN ('buyIn', 'refund', 'earlyCashOut', 'cashOut') THEN
    NEW.table_session_id := CASE
      WHEN NEW.kind <> 'refund' OR taken_cents IS NOT NULL THEN NEW.ref::uuid
    END;
  END IF;

  IF NEW.kind = 'buyIn' THEN
    INSERT INTO public.table_sessions (id, user_id, table_code, opened_at)
    VALUES (NEW.table_session_id, NEW.user_id, NEW.table_code, NEW.created_at);
  ELSIF NEW.kind IN ('refund', 'cashOut') THEN
    UPDATE public.table_sessions SET closed_at = NEW.created_at
    WHERE id = NEW.table_session_id;
  END IF;

  -- After the table session opens or closes, since this asks whether one is open.
  wallet_worth_cents := NEW.balance_after_cents - NEW.debt_after_cents;
  IF is_new_wallet THEN
    INSERT INTO public.player_stats
      (user_id, net_worth_cents, peak_net_worth_cents)
    VALUES (NEW.user_id, wallet_worth_cents, wallet_worth_cents);
  ELSIF NOT EXISTS (
    SELECT FROM public.table_sessions
    WHERE user_id = NEW.user_id AND closed_at IS NULL
  ) THEN
    -- Nothing is at a table, so the wallet is all of it. This is also where a
    -- round that was never saved stops counting.
    UPDATE public.player_stats
    SET net_worth_cents = wallet_worth_cents,
        peak_net_worth_cents = greatest(
          peak_net_worth_cents, wallet_worth_cents)
    WHERE user_id = NEW.user_id;
  ELSIF NEW.kind = 'grant' THEN
    -- The one row that changes net worth with chips at a table. The peak waits
    -- for the next round or the cash-out, since a round that has already lost
    -- those chips may not be saved yet.
    UPDATE public.player_stats
    SET net_worth_cents = net_worth_cents
          + NEW.balance_change_cents - NEW.debt_change_cents
    WHERE user_id = NEW.user_id;
  END IF;

  RETURN NEW;
END;
$$;


-- THE ROUNDS' SIDE -----------------------------------------------------------

-- Counts a seat's round toward its player. While the table session is open, net
-- worth moves by the round's net. Once it has closed, the wallet already has the
-- round, which can then only raise the peak.
CREATE FUNCTION count_round() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  -- 0 for a player's second seat in one round.
  new_rounds integer;
  worth_after_cents bigint;
BEGIN
  -- save_round has this lock already, but not a call of 0009's that was running
  -- as this migration began. Without it, the check for an open table session can
  -- miss a cash-out that's landing, and count the round twice.
  PERFORM FROM public.wallets
  WHERE user_id = NEW.user_id
  FOR NO KEY UPDATE;

  new_rounds := CASE WHEN EXISTS (
    SELECT FROM public.round_players
    WHERE round_id = NEW.round_id AND user_id = NEW.user_id
  ) THEN 0 ELSE 1 END;

  INSERT INTO public.game_stats AS stats
    (user_id, game, rounds, wagered_cents, net_cents, wins, losses, pushes,
     biggest_win_cents)
  SELECT NEW.user_id, tables.game, new_rounds, NEW.wagered_cents,
    NEW.net_cents, (NEW.net_cents > 0)::integer, (NEW.net_cents < 0)::integer,
    (NEW.net_cents = 0)::integer, greatest(NEW.net_cents, 0)
  FROM public.rounds
  JOIN public.tables ON tables.id = rounds.table_id
  WHERE rounds.id = NEW.round_id
  ON CONFLICT (user_id, game) DO UPDATE
  SET rounds = stats.rounds + EXCLUDED.rounds,
      wagered_cents = stats.wagered_cents + EXCLUDED.wagered_cents,
      net_cents = stats.net_cents + EXCLUDED.net_cents,
      wins = stats.wins + EXCLUDED.wins,
      losses = stats.losses + EXCLUDED.losses,
      pushes = stats.pushes + EXCLUDED.pushes,
      biggest_win_cents = greatest(
        stats.biggest_win_cents, EXCLUDED.biggest_win_cents);

  IF EXISTS (
    SELECT FROM public.table_sessions
    WHERE id = NEW.table_session_id AND closed_at IS NULL
  ) THEN
    UPDATE public.player_stats
    SET net_worth_cents = net_worth_cents + NEW.net_cents,
        peak_net_worth_cents = greatest(
          peak_net_worth_cents, net_worth_cents + NEW.net_cents),
        last_round_at = greatest(last_round_at, NEW.ended_at)
    WHERE user_id = NEW.user_id;
    RETURN NEW;
  END IF;

  -- What they sat down with, and the session's rounds and grants up to this one.
  -- The rounds are found by time, since no index has the session, with a minute
  -- for a table whose clock is behind the database's. A grant that came after the
  -- session, such as the top-up right after a cash-out, isn't part of it.
  SELECT buy_ins.balance_after_cents - buy_ins.balance_change_cents
      - buy_ins.debt_after_cents
    + NEW.net_cents
    + coalesce((
        SELECT sum(net_cents)::bigint FROM public.round_players
        WHERE user_id = NEW.user_id
          AND table_session_id = NEW.table_session_id
          AND ended_at >= table_sessions.opened_at - interval '1 minute'
          AND (ended_at, round_id, seat)
            < (NEW.ended_at, NEW.round_id, NEW.seat)
      ), 0)
    + coalesce((
        SELECT sum(balance_change_cents - debt_change_cents)::bigint
        FROM public.ledger AS grants
        WHERE grants.user_id = NEW.user_id AND grants.kind = 'grant'
          AND grants.id > buy_ins.id
          AND grants.created_at < table_sessions.closed_at
          AND grants.created_at < NEW.ended_at
      ), 0)
  INTO worth_after_cents
  FROM public.table_sessions
  JOIN public.ledger AS buy_ins
    ON buy_ins.table_session_id = table_sessions.id AND buy_ins.kind = 'buyIn'
  WHERE table_sessions.id = NEW.table_session_id;

  UPDATE public.player_stats
  SET peak_net_worth_cents = greatest(
        peak_net_worth_cents, worth_after_cents),
      last_round_at = greatest(last_round_at, NEW.ended_at)
  WHERE user_id = NEW.user_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER round_players_count_round
BEFORE INSERT ON round_players
FOR EACH ROW EXECUTE FUNCTION count_round();

-- 0009's, but it locks its players' wallets and adds the seats in order. A round
-- does wait for a locked wallet now, whatever lock_wallets' comment in 0001 says.
--
-- p_players: [{ seat, userId, tableSessionId, wageredCents, netCents }]
-- p_hands: [{ seat, hand, betCents, netCents, result, isDoubled, isNatural,
--             moves, basicMoves }], or [] at roulette
CREATE OR REPLACE FUNCTION save_round(
  p_instance_id uuid,
  p_table_code text,
  p_game text,
  p_rules jsonb,
  p_seq bigint,
  p_ended_at timestamptz,
  p_outcome text,
  p_shoe_cards_left smallint,
  p_hi_lo_count smallint,
  p_players jsonb,
  p_hands jsonb,
  p_summary jsonb
) RETURNS boolean
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  saved_table_id bigint;
  -- The table's own, whatever p_game says about one that's already stored.
  saved_game text;
  saved_round_id bigint;
  has_hands boolean;
BEGIN
  SELECT id, game INTO saved_table_id, saved_game
  FROM public.tables WHERE instance_id = p_instance_id;

  IF NOT FOUND THEN
    -- Waits for anyone adding the same table. The statement after it then finds
    -- the row, whoever added it.
    INSERT INTO public.tables (instance_id, code, game, rules)
    VALUES (p_instance_id, p_table_code, p_game, p_rules)
    ON CONFLICT (instance_id) DO NOTHING;

    SELECT id, game INTO STRICT saved_table_id, saved_game
    FROM public.tables WHERE instance_id = p_instance_id;
  END IF;

  INSERT INTO public.rounds
    (table_id, seq, ended_at, outcome, shoe_cards_left, hi_lo_count)
  VALUES
    (saved_table_id, p_seq, p_ended_at, p_outcome, p_shoe_cards_left,
     p_hi_lo_count)
  ON CONFLICT (table_id, seq) DO NOTHING
  RETURNING id INTO saved_round_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF coalesce(jsonb_array_length(p_players), 0) = 0 THEN
    RAISE EXCEPTION 'round % has no players', p_seq
      USING ERRCODE = 'check_violation';
  END IF;

  has_hands := coalesce(jsonb_array_length(p_hands), 0) > 0;
  IF has_hands <> (saved_game = 'blackjack')
    OR has_hands <> (p_shoe_cards_left IS NOT NULL)
    OR has_hands <> (p_hi_lo_count IS NOT NULL)
  THEN
    RAISE EXCEPTION 'round % needs hands, cards left and a count at blackjack, and only there', p_seq
      USING ERRCODE = 'check_violation';
  END IF;

  IF has_hands AND EXISTS (
    SELECT FROM jsonb_to_recordset(p_players) AS player (seat smallint)
    WHERE NOT EXISTS (
      SELECT FROM jsonb_to_recordset(p_hands) AS dealt (seat smallint)
      WHERE dealt.seat = player.seat
    )
  ) THEN
    RAISE EXCEPTION 'round % has a seat with no hand', p_seq
      USING ERRCODE = 'check_violation';
  END IF;

  -- The Worker from before this sends another key. It drops a round that breaks a
  -- constraint, and keeps one that fails like this for the new Worker to send.
  IF EXISTS (
    SELECT FROM jsonb_to_recordset(p_players) AS player ("tableSessionId" uuid)
    WHERE "tableSessionId" IS NULL
  ) THEN
    RAISE EXCEPTION 'round % has a player with no table session', p_seq
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;

  -- All at once, or the trigger would lock them in the order of their seats, and
  -- a round and a cash-out could each wait for the other.
  PERFORM public.lock_wallets(ARRAY(
    SELECT "userId" FROM jsonb_to_recordset(p_players) AS player ("userId" uuid)
  ));

  INSERT INTO public.round_players
    (round_id, seat, user_id, table_session_id, wagered_cents, net_cents,
     ended_at)
  SELECT saved_round_id, seat, "userId", "tableSessionId", "wageredCents",
    "netCents", p_ended_at
  FROM jsonb_to_recordset(p_players) AS (
    seat smallint, "userId" uuid, "tableSessionId" uuid,
    "wageredCents" bigint, "netCents" bigint
  )
  ORDER BY seat;

  INSERT INTO public.blackjack_hands
    (round_id, seat, hand, bet_cents, net_cents, result, is_doubled,
     is_natural, moves, basic_moves)
  SELECT saved_round_id, seat, hand, "betCents", "netCents", result,
    "isDoubled", "isNatural", moves, coalesce("basicMoves", "bestMoves")
  FROM jsonb_to_recordset(p_hands) AS (
    seat smallint, hand smallint, "betCents" bigint, "netCents" bigint,
    result text, "isDoubled" boolean, "isNatural" boolean, moves text,
    "basicMoves" text, "bestMoves" text
  );

  INSERT INTO public.round_details (round_id, summary)
  VALUES (saved_round_id, p_summary);

  RETURN true;
END;
$$;


-- WHAT THE WORKER MAY DO -----------------------------------------------------
-- It reads both tables, and only the triggers write them.

GRANT SELECT ON player_stats, game_stats TO aceface_worker;
