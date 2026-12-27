-- Run as aceface_owner, which roles.sql makes.
--
-- Money is in cents, as bigint. Our own ids are bigint, and players' are uuid.


-- ACCOUNTS -------------------------------------------------------------------
-- Better Auth's own tables, as its CLI writes them for Postgres with
-- generateId "uuid". The one change is uuidv7() where it has gen_random_uuid():
-- those ids go up with time, so new rows land at the end of each index.

CREATE TABLE "user" (
  "id" uuid NOT NULL DEFAULT uuidv7() PRIMARY KEY,
  "name" text NOT NULL,
  "email" text NOT NULL UNIQUE,
  "emailVerified" boolean NOT NULL,
  "image" text,
  "createdAt" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "isAnonymous" boolean,
  "username" text UNIQUE
);

CREATE TABLE "session" (
  "id" uuid NOT NULL DEFAULT uuidv7() PRIMARY KEY,
  "expiresAt" timestamptz NOT NULL,
  "token" text NOT NULL UNIQUE,
  "createdAt" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" timestamptz NOT NULL,
  "ipAddress" text,
  "userAgent" text,
  "userId" uuid NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE
);

CREATE INDEX "session_userId_idx" ON "session" ("userId");

CREATE TABLE "account" (
  "id" uuid NOT NULL DEFAULT uuidv7() PRIMARY KEY,
  "accountId" text NOT NULL,
  "providerId" text NOT NULL,
  "userId" uuid NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  "scope" text,
  "password" text,
  "createdAt" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" timestamptz NOT NULL
);

CREATE INDEX "account_userId_idx" ON "account" ("userId");

CREATE TABLE "verification" (
  "id" uuid NOT NULL DEFAULT uuidv7() PRIMARY KEY,
  "identifier" text NOT NULL,
  "value" text NOT NULL,
  "expiresAt" timestamptz NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "verification_identifier_idx" ON "verification" ("identifier");

-- Emails sent in the last day, counted before another is sent. The limit for
-- everyone is 500 a day, so the table is too small to need an index.
CREATE TABLE email_sends (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  inbox text NOT NULL,
  ip text NOT NULL,
  sent_at timestamptz NOT NULL
);

-- Passwords tried in the last few minutes, counted before another is checked.
CREATE TABLE password_guesses (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL,
  ip text NOT NULL,
  guessed_at timestamptz NOT NULL
);

CREATE INDEX password_guesses_email_idx ON password_guesses (email);
CREATE INDEX password_guesses_ip_idx ON password_guesses (ip);
CREATE INDEX password_guesses_guessed_at_idx ON password_guesses (guessed_at);


-- MONEY ----------------------------------------------------------------------
-- A wallet changes only when a row goes into ledger. The trigger
-- ledger_moves_money does the rest, and is the only writer of wallets and
-- open_sittings.

-- The spare room in each page lets an update stay in its own page, so it
-- doesn't have to touch the index.
CREATE TABLE wallets (
  user_id uuid PRIMARY KEY REFERENCES "user" ("id"),
  balance_cents bigint NOT NULL DEFAULT 0,
  debt_cents bigint NOT NULL DEFAULT 0,
  CONSTRAINT wallets_balance_check CHECK (balance_cents >= 0),
  CONSTRAINT wallets_debt_check CHECK (debt_cents >= 0)
) WITH (fillfactor = 70);

CREATE TABLE ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES wallets (user_id),
  -- 'wallet' for money that moves at no table.
  table_code text NOT NULL,
  -- What makes a repeat the same movement: a request's key, a sitting's id, or
  -- a fixed word such as 'signup'.
  ref text NOT NULL,
  kind text NOT NULL,
  balance_change_cents bigint NOT NULL,
  debt_change_cents bigint NOT NULL,
  -- The wallet right after this row. The trigger fills in both.
  balance_after_cents bigint NOT NULL,
  debt_after_cents bigint NOT NULL,
  -- Only on a marker lent at a seat: the ref of the sitting it was lent in.
  sitting_ref uuid,
  created_at timestamptz NOT NULL,

  CONSTRAINT ledger_movement_key UNIQUE (user_id, table_code, ref, kind),

  CONSTRAINT ledger_kind_check CHECK (kind IN (
    'grant', 'marker', 'repayment', 'bankruptcy',
    'buyIn', 'refund', 'earlyCashOut', 'cashOut'
  )),

  CONSTRAINT ledger_table_code_check CHECK (
    (table_code <> 'wallet')
    = (kind IN ('buyIn', 'refund', 'earlyCashOut', 'cashOut'))
  ),

  CONSTRAINT ledger_signs_check CHECK (CASE kind
    WHEN 'grant' THEN balance_change_cents >= 0 AND debt_change_cents <= 0
    -- One lent at a seat adds only debt, since the chips are already there.
    WHEN 'marker' THEN debt_change_cents > 0
      AND balance_change_cents
        = CASE WHEN sitting_ref IS NULL THEN debt_change_cents ELSE 0 END
    WHEN 'repayment' THEN balance_change_cents < 0
      AND debt_change_cents = balance_change_cents
    WHEN 'bankruptcy' THEN balance_change_cents > 0 AND debt_change_cents < 0
    WHEN 'buyIn' THEN balance_change_cents <= 0 AND debt_change_cents = 0
    ELSE balance_change_cents >= 0 AND debt_change_cents = 0
  END),

  CONSTRAINT ledger_sitting_ref_check CHECK (
    sitting_ref IS NULL OR kind = 'marker'
  )
);

-- A player's ledger in order. The unique key can't give that.
CREATE INDEX ledger_user_id_idx ON ledger (user_id, id);

-- The buy-ins with no cashOut or refund yet: who has money at which table.
CREATE TABLE open_sittings (
  user_id uuid NOT NULL REFERENCES wallets (user_id),
  table_code text NOT NULL,
  ref text NOT NULL,
  PRIMARY KEY (user_id, table_code, ref)
);

-- Takes the wallet's lock before anything else, so one player's rows get their
-- ids, times and running totals in the order they were applied, whether or not
-- the caller locked first. It can't make a caller's own check safe: that ran
-- before the row got here. See lock_wallets.
CREATE FUNCTION move_money() RETURNS trigger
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
  -- Failing lets it try again, where a refund of nothing would close the sitting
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

    -- An early cash-out leaves the sitting open, for the cash-out after it.
    IF EXISTS (
      SELECT FROM public.ledger
      WHERE user_id = NEW.user_id AND table_code = NEW.table_code
        AND ref = NEW.ref AND kind = 'earlyCashOut'
    ) THEN
      RAISE EXCEPTION 'refund % comes after an early cash-out', NEW.ref
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- Money comes back only from an open sitting. A refund with no buy-in gives
  -- nothing, and stays to keep out one that arrives late.
  IF (NEW.kind IN ('earlyCashOut', 'cashOut') OR taken_cents IS NOT NULL)
    AND NOT EXISTS (
      SELECT FROM public.open_sittings
      WHERE user_id = NEW.user_id AND table_code = NEW.table_code
        AND ref = NEW.ref
    )
  THEN
    RAISE EXCEPTION 'sitting % is not open', NEW.ref
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.wallets
  SET balance_cents = balance_cents + NEW.balance_change_cents,
      debt_cents = debt_cents + NEW.debt_change_cents
  WHERE user_id = NEW.user_id
  RETURNING balance_cents, debt_cents
  INTO NEW.balance_after_cents, NEW.debt_after_cents;

  IF NEW.kind = 'buyIn' THEN
    INSERT INTO public.open_sittings (user_id, table_code, ref)
    VALUES (NEW.user_id, NEW.table_code, NEW.ref);
  ELSIF NEW.kind IN ('refund', 'cashOut') THEN
    DELETE FROM public.open_sittings
    WHERE user_id = NEW.user_id AND table_code = NEW.table_code
      AND ref = NEW.ref;
  END IF;

  -- The row already has an id, drawn before the wait for the lock.
  NEW.id := nextval('public.ledger_id_seq');
  NEW.created_at := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE TRIGGER ledger_moves_money
BEFORE INSERT ON ledger
FOR EACH ROW EXECUTE FUNCTION move_money();

-- Holds these players' wallets until the transaction ends. Call it first, on
-- its own, with everyone the transaction moves money for. A check such as "has
-- no open sitting" is only safe in a statement after it: one in the same
-- statement can read what was there before the wait.
--
-- It's a function because SELECT ... FOR UPDATE needs the right to UPDATE
-- wallets, which the Worker doesn't have. NO KEY, or it would hold up saving a
-- round, whose rows point at its players' wallets.
CREATE FUNCTION lock_wallets(user_ids uuid[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  -- Always in the same order, or two callers could each wait for the other.
  PERFORM FROM public.wallets
  WHERE user_id = ANY (user_ids)
  ORDER BY user_id
  FOR NO KEY UPDATE;
END;
$$;


-- LIVE TABLES ----------------------------------------------------------------

-- The tables players made that can still be joined by their code, for the lobby
-- and the way in. A row goes a day after its table empties. The permanent
-- tables, main and roulette, are never here.
CREATE TABLE live_tables (
  code text PRIMARY KEY,
  creator_id uuid NOT NULL REFERENCES "user" ("id"),
  ip text NOT NULL,
  -- The key the request to make it came with, so a repeat finds the same table.
  idempotency_key uuid NOT NULL,
  name text,
  seats_taken smallint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL,
  -- Null until someone opens it.
  last_visit_at timestamptz,
  -- Also finds a creator's tables, to count today's.
  CONSTRAINT live_tables_request_key UNIQUE (creator_id, idempotency_key)
);

CREATE INDEX live_tables_ip_idx ON live_tables (ip, created_at);

CREATE INDEX live_tables_unopened_idx ON live_tables (created_at)
WHERE last_visit_at IS NULL;

CREATE INDEX live_tables_lobby_idx
ON live_tables (seats_taken, created_at DESC, code)
WHERE seats_taken > 0;

-- Who has been to each live table, so a change to a player's wallet or name can
-- be sent to every table they may have open.
CREATE TABLE table_visits (
  user_id uuid NOT NULL REFERENCES "user" ("id"),
  code text NOT NULL REFERENCES live_tables (code) ON DELETE CASCADE,
  PRIMARY KEY (user_id, code)
);

CREATE INDEX table_visits_code_idx ON table_visits (code);


-- ROUNDS ---------------------------------------------------------------------
-- The history of play. The Worker adds to it and never changes it.

-- Every table a round has finished at, for good. A code can be used again once
-- its table is gone, and each preview has a main of its own, so instance_id is
-- what tells two tables apart.
CREATE TABLE tables (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  instance_id uuid NOT NULL UNIQUE,
  code text NOT NULL,
  game text NOT NULL,
  -- As they were at its first round, without the time limits, which can change
  -- at a table that exists. A rule the engine adds later is missing here, which
  -- means what tables did before there was one.
  rules jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tables_game_check CHECK (game IN ('blackjack', 'roulette'))
);

CREATE TABLE rounds (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  table_id bigint NOT NULL REFERENCES tables (id),
  -- The table's event number as the round ended.
  seq bigint NOT NULL,
  ended_at timestamptz NOT NULL,
  -- The result in a word, as each game puts it. In roulette it's the pocket,
  -- such as 17 or 00. In blackjack it's the dealer's hand: blackjack, bust, or
  -- the total they stopped on, which is under 17 when nobody was left to beat.
  outcome text NOT NULL,
  -- Both as bets locked, and only in blackjack. The count is Hi-Lo's, and what
  -- a player could have known, so it never includes a card nobody saw.
  shoe_cards_left smallint,
  hi_lo_count smallint,
  CONSTRAINT rounds_table_seq_key UNIQUE (table_id, seq),
  CONSTRAINT rounds_outcome_check CHECK (length(outcome) BETWEEN 1 AND 20),
  CONSTRAINT rounds_shoe_check CHECK (
    (shoe_cards_left IS NULL) = (hi_lo_count IS NULL)
    AND shoe_cards_left >= 0
  )
);

-- What a round came to for each seat that bet, and for whoever held the seat as
-- bets locked.
CREATE TABLE round_players (
  round_id bigint NOT NULL REFERENCES rounds (id),
  seat smallint NOT NULL,
  user_id uuid NOT NULL REFERENCES wallets (user_id),
  -- The ledger's ref for the sitting the bet came from.
  sitting_ref uuid NOT NULL,
  -- Everything bet in the round: doubles, splits and insurance too.
  wagered_cents bigint NOT NULL,
  net_cents bigint NOT NULL,
  -- The round's, copied so a player's rounds can be read in order from one index.
  ended_at timestamptz NOT NULL,
  PRIMARY KEY (round_id, seat),
  CONSTRAINT round_players_seat_check CHECK (seat > 0),
  CONSTRAINT round_players_cents_check CHECK (
    wagered_cents > 0 AND net_cents >= -wagered_cents
  )
);

CREATE INDEX round_players_user_id_idx
ON round_players (user_id, ended_at, round_id);

CREATE TABLE blackjack_hands (
  round_id bigint NOT NULL,
  seat smallint NOT NULL,
  -- The engine's id for the hand, which is unique in its round. A seat's lowest
  -- is the hand it was dealt, and the others were split from it.
  hand smallint NOT NULL,
  -- What the hand played for in the end, so a double's whole bet.
  bet_cents bigint NOT NULL,
  -- Without insurance, which is only in round_players and round_details.
  net_cents bigint NOT NULL,
  result text NOT NULL,
  is_doubled boolean NOT NULL,
  -- A two-card 21 as dealt, whatever it settled as.
  is_natural boolean NOT NULL,
  -- A letter for each decision on the hand, and basic strategy's pick for each.
  -- H hit, S stand, D double, P split, R surrender. On a seat's first hand they
  -- can start with an answer to insurance or even money: I took insurance,
  -- E took even money, N took neither. Running out of time or leaving counts as
  -- the player's move, S for a hand stood for them and N for an offer they
  -- didn't answer. A hand that stands by itself, as at 21, gets no letter.
  moves text NOT NULL,
  best_moves text NOT NULL,
  PRIMARY KEY (round_id, hand),
  FOREIGN KEY (round_id, seat) REFERENCES round_players (round_id, seat),
  CONSTRAINT blackjack_hands_bet_check CHECK (bet_cents > 0),
  CONSTRAINT blackjack_hands_result_check CHECK (result IN (
    'blackjack', 'win', 'push', 'lose', 'bust', 'surrender', 'evenMoney'
  )),
  CONSTRAINT blackjack_hands_moves_check CHECK (
    moves ~ '^[IEN]?[HSDPR]*$'
    AND best_moves ~ '^N?[HSDPR]*$'
    AND length(moves) = length(best_moves)
  )
);

-- The game's own record of the round, with every card or every chip. Apart from
-- rounds so that old ones can move to R2.
CREATE TABLE round_details (
  round_id bigint PRIMARY KEY REFERENCES rounds (id),
  summary jsonb NOT NULL
);

-- Saves a finished round in one trip, along with its table when that's new.
-- False, with nothing changed, when the round is already saved. A round with
-- something missing fails, and none of it is saved.
--
-- p_players: [{ seat, userId, sittingRef, wageredCents, netCents }]
-- p_hands: [{ seat, hand, betCents, netCents, result, isDoubled, isNatural,
--             moves, bestMoves }], or [] at roulette
CREATE FUNCTION save_round(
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
     is_natural, moves, best_moves)
  SELECT saved_round_id, seat, hand, "betCents", "netCents", result,
    "isDoubled", "isNatural", moves, "bestMoves"
  FROM jsonb_to_recordset(p_hands) AS (
    seat smallint, hand smallint, "betCents" bigint, "netCents" bigint,
    result text, "isDoubled" boolean, "isNatural" boolean, moves text,
    "bestMoves" text
  );

  INSERT INTO public.round_details (round_id, summary)
  VALUES (saved_round_id, p_summary);

  RETURN true;
END;
$$;


-- WHAT THE WORKER MAY DO -----------------------------------------------------
-- The owner needs no grants, since it owns the tables. The Worker gets nothing
-- that isn't granted, so a migration that adds a table has to grant it too.

-- Functions are open to everyone until this is taken back. The first is for those
-- aceface_owner makes later. It can't be limited to a schema, which would leave
-- the built-in default as it is.
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
REVOKE ALL ON FUNCTION
  move_money(),
  lock_wallets(uuid[]),
  save_round(uuid, text, text, jsonb, bigint, timestamptz, text, smallint,
    smallint, jsonb, jsonb, jsonb)
FROM PUBLIC;

-- Accounts. A user is never deleted, since a wallet points at it.
GRANT SELECT, INSERT, UPDATE ON "user" TO aceface_worker;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON "session", "account", "verification" TO aceface_worker;
GRANT SELECT, INSERT, DELETE ON email_sends, password_guesses TO aceface_worker;

-- Money. The columns left out of the insert are the trigger's to fill in.
GRANT SELECT ON wallets, open_sittings, ledger TO aceface_worker;
GRANT INSERT (user_id, table_code, ref, kind, balance_change_cents,
    debt_change_cents, sitting_ref)
  ON ledger TO aceface_worker;
GRANT EXECUTE ON FUNCTION lock_wallets(uuid[]) TO aceface_worker;

-- Live tables. Deleting one takes its visits along without a grant for them.
GRANT SELECT, INSERT, DELETE ON live_tables TO aceface_worker;
GRANT UPDATE (last_visit_at, seats_taken) ON live_tables TO aceface_worker;
GRANT SELECT, INSERT ON table_visits TO aceface_worker;

-- Rounds are added and never changed. save_round runs with the Worker's own
-- rights, so it needs these.
GRANT SELECT, INSERT
  ON tables, rounds, round_players, blackjack_hands, round_details
  TO aceface_worker;
GRANT EXECUTE ON FUNCTION
  save_round(uuid, text, text, jsonb, bigint, timestamptz, text, smallint,
    smallint, jsonb, jsonb, jsonb)
  TO aceface_worker;
