-- A player's stay at a table, which was only an id copied into ledger.ref,
-- ledger.sitting_ref, round_players.sitting_ref and open_sittings, gets a table of
-- its own. The ledger and the rounds point at it with real keys.
--
-- Nothing here suits the Worker from before it. Every function keeps its
-- signature, and so its grant.


-- The ledger can't move until the new trigger is there, or a buy-in could land
-- after the sessions are filled in.
LOCK TABLE ledger, round_players IN ACCESS EXCLUSIVE MODE;

-- One row for each stay at one table, from the buy-in to the cashOut or refund,
-- however many seats it has. Only the ledger's trigger writes it.
CREATE TABLE table_sessions (
  -- The ref of its rows in the ledger.
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES wallets (user_id),
  table_code text NOT NULL,
  opened_at timestamptz NOT NULL,
  -- Null while the table has money of the player's.
  closed_at timestamptz
);

-- Who has money at which table. A search by table alone reads all of it, which is
-- short, since it has only the open ones.
CREATE INDEX table_sessions_open_idx ON table_sessions (user_id, table_code)
WHERE closed_at IS NULL;

INSERT INTO table_sessions (id, user_id, table_code, opened_at, closed_at)
SELECT ref::uuid, user_id, table_code, created_at, (
  SELECT endings.created_at FROM ledger AS endings
  WHERE endings.user_id = buy_ins.user_id
    AND endings.table_code = buy_ins.table_code
    AND endings.ref = buy_ins.ref AND endings.kind IN ('refund', 'cashOut')
)
FROM ledger AS buy_ins
WHERE kind = 'buyIn';


-- THE LEDGER AND THE ROUNDS --------------------------------------------------
-- A row whose session had no buy-in fails its foreign key, and all of this with it.

-- The session a row belongs to. The trigger fills it in from the ref, except on a
-- marker lent at a seat, which comes with it. ledger_signs_check follows the name.
ALTER TABLE ledger RENAME COLUMN sitting_ref TO table_session_id;
ALTER TABLE ledger DROP CONSTRAINT ledger_sitting_ref_check;

UPDATE ledger SET table_session_id = ref::uuid
WHERE kind IN ('buyIn', 'earlyCashOut', 'cashOut')
  OR (kind = 'refund' AND EXISTS (
    SELECT FROM ledger AS buy_ins
    WHERE buy_ins.user_id = ledger.user_id
      AND buy_ins.table_code = ledger.table_code
      AND buy_ins.ref = ledger.ref AND buy_ins.kind = 'buyIn'
  ));

ALTER TABLE ledger
  ADD CONSTRAINT ledger_table_session_id_fkey
    FOREIGN KEY (table_session_id) REFERENCES table_sessions (id),
  ADD CONSTRAINT ledger_table_session_id_check CHECK (CASE
    WHEN kind IN ('buyIn', 'earlyCashOut', 'cashOut')
      THEN table_session_id IS NOT NULL
    -- A refund has none when there was no buy-in, and a marker when it's lent to
    -- the wallet.
    WHEN kind IN ('refund', 'marker') THEN true
    ELSE table_session_id IS NULL
  END);

CREATE INDEX ledger_table_session_id_idx ON ledger (table_session_id)
WHERE table_session_id IS NOT NULL;

-- The session the bet came from.
ALTER TABLE round_players RENAME COLUMN sitting_ref TO table_session_id;
ALTER TABLE round_players RENAME CONSTRAINT round_players_sitting_ref_not_null
  TO round_players_table_session_id_not_null;
ALTER TABLE round_players
  ADD CONSTRAINT round_players_table_session_id_fkey
    FOREIGN KEY (table_session_id) REFERENCES table_sessions (id);

-- 0001's, but it opens and closes table sessions.
CREATE OR REPLACE FUNCTION move_money() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  -- What the buy-in took, for a refund of one that happened.
  taken_cents bigint;
BEGIN
  -- A player's first grant opens their wallet.
  IF NEW.kind = 'grant' THEN
    INSERT INTO public.wallets (user_id) VALUES (NEW.user_id)
    ON CONFLICT DO NOTHING;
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

  RETURN NEW;
END;
$$;

DROP TABLE open_sittings;


-- THE MOVEMENTS --------------------------------------------------------------
-- 0002's, but money at a table is an open table session.

-- The session with the player's money. Null when no table has any.
ALTER TYPE wallet_movement RENAME ATTRIBUTE sitting_table_code TO open_table_code;
ALTER TYPE wallet_movement RENAME ATTRIBUTE sitting_ref TO table_session_id;
ALTER TYPE wallet_movement ALTER ATTRIBUTE table_session_id TYPE uuid;

CREATE OR REPLACE FUNCTION read_movement(
  p_user_id uuid,
  p_kind text,
  p_ref text,
  p_utc_day text,
  p_applied boolean
) RETURNS SETOF wallet_movement
LANGUAGE sql SET search_path = ''
AS $$
  SELECT p_applied, wallets.balance_cents, wallets.debt_cents,
    EXISTS (
      SELECT FROM public.ledger AS bankruptcies
      WHERE bankruptcies.user_id = wallets.user_id
        AND bankruptcies.table_code = 'wallet'
        AND bankruptcies.ref = p_utc_day AND bankruptcies.kind = 'bankruptcy'
    ),
    entries.balance_change_cents, table_sessions.table_code, table_sessions.id
  FROM public.wallets
  LEFT JOIN public.ledger AS entries
    ON entries.user_id = wallets.user_id AND entries.table_code = 'wallet'
    AND entries.ref = p_ref AND entries.kind = p_kind
  LEFT JOIN public.table_sessions
    ON table_sessions.user_id = wallets.user_id
    AND table_sessions.closed_at IS NULL
  WHERE wallets.user_id = p_user_id
  -- A session with an early cash-out has only a hand left in it. Of the others,
  -- the earliest took the whole wallet.
  ORDER BY
    EXISTS (
      SELECT FROM public.ledger AS payouts
      WHERE payouts.table_session_id = table_sessions.id
        AND payouts.kind = 'earlyCashOut'
    ),
    table_sessions.opened_at
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION saved_top_up(p_user_id uuid, p_saved_balance_cents bigint)
RETURNS void
LANGUAGE sql SET search_path = ''
AS $$
  INSERT INTO public.ledger
    (user_id, table_code, ref, kind, balance_change_cents, debt_change_cents)
  SELECT user_id, 'wallet', 'save-top-up', 'grant',
    greatest(0, p_saved_balance_cents - balance_cents), 0
  FROM public.wallets
  WHERE user_id = p_user_id
    AND NOT EXISTS (
      SELECT FROM public.table_sessions
      WHERE table_sessions.user_id = wallets.user_id AND closed_at IS NULL
    )
    AND EXISTS (
      SELECT FROM public.ledger
      WHERE ledger.user_id = wallets.user_id AND ledger.table_code = 'wallet'
        AND ledger.ref = 'save-debt' AND ledger.kind = 'grant'
    );
$$;

CREATE OR REPLACE FUNCTION buy_in(p_user_id uuid, p_table_code text, p_ref text)
RETURNS bigint
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  PERFORM public.lock_wallets(ARRAY[p_user_id]);

  INSERT INTO public.ledger
    (user_id, table_code, ref, kind, balance_change_cents, debt_change_cents)
  SELECT user_id, p_table_code, p_ref, 'buyIn', -balance_cents, 0
  FROM public.wallets
  WHERE user_id = p_user_id
    AND NOT EXISTS (
      SELECT FROM public.table_sessions
      WHERE table_sessions.user_id = wallets.user_id AND closed_at IS NULL
    )
    AND NOT EXISTS (
      SELECT FROM public.ledger
      WHERE ledger.user_id = wallets.user_id
        AND ledger.table_code = p_table_code
        AND ledger.ref = p_ref AND ledger.kind = 'refund'
    );

  RETURN (
    SELECT -balance_change_cents FROM public.ledger
    WHERE user_id = p_user_id AND table_code = p_table_code
      AND ref = p_ref AND kind = 'buyIn'
  );
END;
$$;

-- p_entries: [{ kind, userId, tableCode, ref, balanceChangeCents,
--               debtChangeCents, tableSessionId }], where kind is marker,
--   earlyCashOut or cashOut, and tableSessionId is only on a marker
CREATE OR REPLACE FUNCTION record_entries(p_entries jsonb, p_saved_balance_cents bigint)
RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  entry record;
BEGIN
  -- Everyone at once, or two tables' entries could each wait for the other's.
  PERFORM public.lock_wallets(ARRAY(
    SELECT "userId" FROM jsonb_to_recordset(p_entries) AS player ("userId" uuid)
  ));

  FOR entry IN
    SELECT * FROM ROWS FROM (
      jsonb_to_recordset(p_entries) AS (
        kind text, "userId" uuid, "tableCode" text, ref text,
        "balanceChangeCents" bigint, "debtChangeCents" bigint,
        "tableSessionId" uuid
      )
    ) WITH ORDINALITY
    ORDER BY ordinality
  LOOP
    INSERT INTO public.ledger
      (user_id, table_code, ref, kind, balance_change_cents, debt_change_cents,
       table_session_id)
    VALUES
      (entry."userId", entry."tableCode", entry.ref, entry.kind,
       entry."balanceChangeCents", entry."debtChangeCents",
       entry."tableSessionId");

    IF entry.kind = 'cashOut' THEN
      PERFORM public.saved_top_up(entry."userId", p_saved_balance_cents);
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION take_marker(
  p_user_id uuid,
  p_key text,
  p_utc_day text,
  p_broke_below_cents bigint,
  p_marker_cents bigint
) RETURNS SETOF wallet_movement
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  PERFORM public.lock_wallets(ARRAY[p_user_id]);

  INSERT INTO public.ledger
    (user_id, table_code, ref, kind, balance_change_cents, debt_change_cents)
  SELECT user_id, 'wallet', p_key, 'marker', p_marker_cents, p_marker_cents
  FROM public.wallets
  WHERE user_id = p_user_id AND balance_cents < p_broke_below_cents
    AND NOT EXISTS (
      SELECT FROM public.table_sessions
      WHERE table_sessions.user_id = wallets.user_id AND closed_at IS NULL
    );

  RETURN QUERY
  SELECT * FROM public.read_movement(p_user_id, 'marker', p_key, p_utc_day, FOUND);
END;
$$;

CREATE OR REPLACE FUNCTION declare_bankruptcy(
  p_user_id uuid,
  p_utc_day text,
  p_broke_below_cents bigint,
  p_starting_grant_cents bigint
) RETURNS SETOF wallet_movement
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  PERFORM public.lock_wallets(ARRAY[p_user_id]);

  INSERT INTO public.ledger
    (user_id, table_code, ref, kind, balance_change_cents, debt_change_cents)
  SELECT user_id, 'wallet', p_utc_day, 'bankruptcy', p_starting_grant_cents,
    -debt_cents
  FROM public.wallets
  WHERE user_id = p_user_id AND debt_cents > 0
    AND balance_cents < p_broke_below_cents
    AND NOT EXISTS (
      SELECT FROM public.table_sessions
      WHERE table_sessions.user_id = wallets.user_id AND closed_at IS NULL
    );

  RETURN QUERY
  SELECT * FROM public.read_movement(
    p_user_id, 'bankruptcy', p_utc_day, p_utc_day, FOUND);
END;
$$;


-- ROUNDS ---------------------------------------------------------------------

-- 0008's, but each player comes with a tableSessionId.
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

  INSERT INTO public.round_players
    (round_id, seat, user_id, table_session_id, wagered_cents, net_cents,
     ended_at)
  SELECT saved_round_id, seat, "userId", "tableSessionId", "wageredCents",
    "netCents", p_ended_at
  FROM jsonb_to_recordset(p_players) AS (
    seat smallint, "userId" uuid, "tableSessionId" uuid,
    "wageredCents" bigint, "netCents" bigint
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


-- LOBBIES --------------------------------------------------------------------

-- 0006's.
CREATE OR REPLACE FUNCTION place_in_lobby(
  p_deployment text,
  p_user_id uuid,
  p_wanted text,
  p_refused text[],
  p_new_code text,
  p_new_free_seats integer,
  p_fill integer,
  p_low_seats integer,
  p_lost_before timestamptz,
  p_now timestamptz,
  OUT lobby_code text,
  OUT has_seat boolean,
  OUT games text[]
)
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  is_new boolean;
  lost_code text;
  hosted_lost_before timestamptz := p_lost_before - interval '24 hours';
BEGIN
  -- 0003 has 1 to 3, 0004 has 4 and 5, and create_lobby has 7 and 8.
  PERFORM pg_advisory_xact_lock(6, hashtext(p_deployment));

  -- The one they asked for is picked whatever its count says. After a deploy
  -- that's still high while everyone comes back.
  SELECT lobbies.code, seating.are_here, lobbies.games
  INTO lobby_code, has_seat, games
  FROM public.lobbies
  CROSS JOIN LATERAL (
    -- With the dash, since a table a player made can have a lobby's code.
    SELECT EXISTS (
      SELECT FROM public.table_sessions
      WHERE table_sessions.user_id = p_user_id
        AND table_sessions.closed_at IS NULL
        AND starts_with(table_sessions.table_code, lobbies.code || '-')
    ) AS are_here
  ) AS seating
  WHERE lobbies.deployment = p_deployment
    AND lobbies.code <> ALL (p_refused)
    AND (
      lobbies.code = p_wanted
      OR seating.are_here
      OR (
        lobbies.host_id IS NULL AND lobbies.people < p_fill
        AND lobbies.free_seats > 0
      )
    )
  ORDER BY lobbies.code IS NOT DISTINCT FROM p_wanted DESC,
    seating.are_here DESC, lobbies.people DESC, lobbies.opened_at, lobbies.code
  LIMIT 1;
  is_new := NOT FOUND;

  IF is_new THEN
    INSERT INTO public.lobbies
      (code, deployment, free_seats, opened_at, last_visit_at)
    VALUES (p_new_code, p_deployment, p_new_free_seats, p_now, p_now)
    ON CONFLICT DO NOTHING
    RETURNING lobbies.code, false INTO lobby_code, has_seat;
    IF NOT FOUND THEN
      RETURN;
    END IF;
  END IF;

  UPDATE public.lobbies SET people = people + 1, last_visit_at = p_now
  WHERE code = lobby_code;

  INSERT INTO public.lobby_visits (user_id, object_name, lobby_code)
  VALUES (p_user_id, lobby_code, lobby_code)
  ON CONFLICT DO NOTHING;

  -- A taken code opens none here, and the next player to be placed tries again.
  IF NOT is_new AND (
    SELECT coalesce(sum(free_seats), 0) FROM public.lobbies
    WHERE deployment = p_deployment AND host_id IS NULL AND people < p_fill
  ) < p_low_seats THEN
    INSERT INTO public.lobbies
      (code, deployment, free_seats, opened_at, last_visit_at)
    VALUES (p_new_code, p_deployment, p_new_free_seats, p_now, p_now)
    ON CONFLICT DO NOTHING;
  END IF;

  -- One at a time, so each is checked against what the last one left. The delete
  -- checks the times again, since a visit to a table takes no lock but the row's.
  FOR lost_code IN
    SELECT code FROM public.lobbies
    WHERE deployment = p_deployment
      AND last_visit_at <
        CASE WHEN host_id IS NULL THEN p_lost_before ELSE hosted_lost_before END
    ORDER BY last_visit_at, code
  LOOP
    DELETE FROM public.lobbies
    WHERE code = lost_code
      AND greatest(last_visit_at, reported_at) <
        CASE WHEN host_id IS NULL THEN p_lost_before ELSE hosted_lost_before END
      AND NOT EXISTS (
        SELECT FROM public.table_sessions
        WHERE closed_at IS NULL AND starts_with(table_code, lost_code || '-')
      )
      AND (
        host_id IS NOT NULL
        OR (
          SELECT coalesce(sum(others.free_seats), 0)
          FROM public.lobbies AS others
          WHERE others.deployment = p_deployment AND others.code <> lost_code
            AND others.host_id IS NULL AND others.people < p_fill
        ) >= p_low_seats
      );
  END LOOP;
END;
$$;

-- 0007's.
CREATE OR REPLACE FUNCTION close_lobby(
  p_deployment text,
  p_code text,
  p_empty_since timestamptz,
  p_fill integer,
  p_low_seats integer
) RETURNS boolean
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(6, hashtext(p_deployment));

  DELETE FROM public.lobbies
  WHERE code = p_code AND deployment = p_deployment
    AND last_visit_at <= p_empty_since
    AND NOT EXISTS (
      -- With the dash, since a table a player made can have a lobby's code.
      SELECT FROM public.table_sessions
      WHERE closed_at IS NULL AND starts_with(table_code, p_code || '-')
    )
    AND (
      host_id IS NOT NULL
      OR (
        SELECT coalesce(sum(others.free_seats), 0) FROM public.lobbies AS others
        WHERE others.deployment = p_deployment AND others.code <> p_code
          AND others.host_id IS NULL AND others.people < p_fill
      ) >= p_low_seats
    );
  RETURN FOUND;
END;
$$;


-- WHAT THE WORKER MAY DO -----------------------------------------------------
-- Its right to insert into ledger.sitting_ref goes with the column to its new
-- name.

GRANT SELECT ON table_sessions TO aceface_worker;
