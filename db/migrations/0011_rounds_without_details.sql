-- A table that can't reach Postgres for long keeps its older rounds without their
-- cards or chips, so that every seat's wager and net still fit. They're saved here
-- with no summary and no hands.

-- False for a round saved that way, which has no row in round_details or
-- blackjack_hands and never will.
ALTER TABLE rounds ADD COLUMN has_details boolean NOT NULL DEFAULT true;

-- 0010's, but a null p_summary saves a round without its details.
--
-- p_players: [{ seat, userId, tableSessionId, wageredCents, netCents }]
-- p_hands: [{ seat, hand, betCents, netCents, result, isDoubled, isNatural,
--             moves, basicMoves }], or [] at roulette or with no summary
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
  is_blackjack boolean;
  has_details boolean := p_summary IS NOT NULL;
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
    (table_id, seq, ended_at, outcome, shoe_cards_left, hi_lo_count,
     has_details)
  VALUES
    (saved_table_id, p_seq, p_ended_at, p_outcome, p_shoe_cards_left,
     p_hi_lo_count, has_details)
  ON CONFLICT (table_id, seq) DO NOTHING
  RETURNING id INTO saved_round_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF coalesce(jsonb_array_length(p_players), 0) = 0 THEN
    RAISE EXCEPTION 'round % has no players', p_seq
      USING ERRCODE = 'check_violation';
  END IF;

  is_blackjack := saved_game = 'blackjack';
  IF is_blackjack <> (p_shoe_cards_left IS NOT NULL)
    OR is_blackjack <> (p_hi_lo_count IS NOT NULL)
  THEN
    RAISE EXCEPTION 'round % needs cards left and a count at blackjack, and only there', p_seq
      USING ERRCODE = 'check_violation';
  END IF;

  has_hands := coalesce(jsonb_array_length(p_hands), 0) > 0;
  IF has_hands <> (is_blackjack AND has_details) THEN
    RAISE EXCEPTION 'round % needs hands at blackjack when it has a summary, and only then', p_seq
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

  IF has_details THEN
    INSERT INTO public.round_details (round_id, summary)
    VALUES (saved_round_id, p_summary);
  END IF;

  RETURN true;
END;
$$;
