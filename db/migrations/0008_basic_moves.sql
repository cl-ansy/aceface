-- Basic strategy's pick for each decision, which isn't always the best one once a
-- player knows the count.
ALTER TABLE blackjack_hands RENAME COLUMN best_moves TO basic_moves;

-- 0001's, but it writes basic_moves. It still reads the key bestMoves, since this
-- runs before the Worker that sends basicMoves deploys, previews of other branches
-- share the database, and a round can wait in a table's outbox with the old key.
-- The arguments are 0001's, so it keeps its grant.
--
-- p_players: [{ seat, userId, sittingRef, wageredCents, netCents }]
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

  INSERT INTO public.round_players
    (round_id, seat, user_id, sitting_ref, wagered_cents, net_cents, ended_at)
  SELECT saved_round_id, seat, "userId", "sittingRef", "wageredCents",
    "netCents", p_ended_at
  FROM jsonb_to_recordset(p_players) AS (
    seat smallint, "userId" uuid, "sittingRef" uuid, "wageredCents" bigint,
    "netCents" bigint
  );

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
