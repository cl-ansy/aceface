-- Each movement the Worker makes, as one function, so it takes one trip.
--
-- Every one of them locks its players' wallets before it checks anything. Each
-- statement in a function sees what committed before that statement began, so a
-- check after the lock is safe, as long as the function stays VOLATILE and the
-- transaction READ COMMITTED. See lock_wallets.
--
-- They run with the Worker's own rights. A repeat is dropped by move_money, whose
-- errors come through as they are. Amounts are arguments, since the engine and
-- the Worker have the constants.


-- WHAT THE MOVEMENTS SHARE ---------------------------------------------------

-- What a movement on a wallet comes back with, whether or not it was made.
CREATE TYPE wallet_movement AS (
  -- True only when this call made it, and not an earlier one.
  applied boolean,
  balance_cents bigint,
  debt_cents bigint,
  is_bankrupt_today boolean,
  -- From the ledger row with the movement's key. Null when there's none, which
  -- means the movement was refused.
  entry_balance_change_cents bigint,
  -- The sitting with the player's money. Null when no table has any.
  sitting_table_code text,
  sitting_ref text
);

-- No row for a player with no wallet.
CREATE FUNCTION read_movement(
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
    entries.balance_change_cents, open_sittings.table_code, open_sittings.ref
  FROM public.wallets
  LEFT JOIN public.ledger AS entries
    ON entries.user_id = wallets.user_id AND entries.table_code = 'wallet'
    AND entries.ref = p_ref AND entries.kind = p_kind
  LEFT JOIN public.open_sittings ON open_sittings.user_id = wallets.user_id
  WHERE wallets.user_id = p_user_id
  -- A sitting with an early cash-out has only a hand left in it. Of the others,
  -- the earliest buy-in took the whole wallet.
  ORDER BY
    EXISTS (
      SELECT FROM public.ledger AS payouts
      WHERE payouts.user_id = open_sittings.user_id
        AND payouts.table_code = open_sittings.table_code
        AND payouts.ref = open_sittings.ref AND payouts.kind = 'earlyCashOut'
    ),
    (
      SELECT buy_ins.id FROM public.ledger AS buy_ins
      WHERE buy_ins.user_id = open_sittings.user_id
        AND buy_ins.table_code = open_sittings.table_code
        AND buy_ins.ref = open_sittings.ref AND buy_ins.kind = 'buyIn'
    )
  LIMIT 1;
$$;

-- Brings a player who saved their account up to p_saved_balance_cents, once,
-- when no table has money of theirs. It's kept even at 0, or a rich player would
-- get it once they'd lost. The caller has locked the wallet.
CREATE FUNCTION saved_top_up(p_user_id uuid, p_saved_balance_cents bigint)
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
      SELECT FROM public.open_sittings
      WHERE open_sittings.user_id = wallets.user_id
    )
    AND EXISTS (
      SELECT FROM public.ledger
      WHERE ledger.user_id = wallets.user_id AND ledger.table_code = 'wallet'
        AND ledger.ref = 'save-debt' AND ledger.kind = 'grant'
    );
$$;


-- SITTINGS -------------------------------------------------------------------

-- Takes the whole wallet to a table and says how much that was, on a repeat too,
-- even after a refund. Null, with nothing taken, when the player has another
-- sitting open or this one's refund came before its buy-in ever landed.
CREATE FUNCTION buy_in(p_user_id uuid, p_table_code text, p_ref text)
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
      SELECT FROM public.open_sittings
      WHERE open_sittings.user_id = wallets.user_id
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

-- Gives a buy-in back. With none to give back it still leaves a row, which keeps
-- out one that arrives late.
CREATE FUNCTION refund(
  p_user_id uuid,
  p_table_code text,
  p_ref text,
  p_saved_balance_cents bigint
) RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  PERFORM public.lock_wallets(ARRAY[p_user_id]);

  INSERT INTO public.ledger
    (user_id, table_code, ref, kind, balance_change_cents, debt_change_cents)
  SELECT p_user_id, p_table_code, p_ref, 'refund',
    coalesce((
      SELECT -balance_change_cents FROM public.ledger
      WHERE user_id = p_user_id AND table_code = p_table_code
        AND ref = p_ref AND kind = 'buyIn'
    ), 0), 0;

  PERFORM public.saved_top_up(p_user_id, p_saved_balance_cents);
END;
$$;

-- Writes what tables have already paid out or lent, in the order given. If one
-- entry fails, none of them are written.
--
-- p_entries: [{ kind, userId, tableCode, ref, balanceChangeCents,
--               debtChangeCents, sittingRef }], where kind is marker,
--   earlyCashOut or cashOut, and sittingRef is only on a marker
CREATE FUNCTION record_entries(p_entries jsonb, p_saved_balance_cents bigint)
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
        "balanceChangeCents" bigint, "debtChangeCents" bigint, "sittingRef" uuid
      )
    ) WITH ORDINALITY
    ORDER BY ordinality
  LOOP
    INSERT INTO public.ledger
      (user_id, table_code, ref, kind, balance_change_cents, debt_change_cents,
       sitting_ref)
    VALUES
      (entry."userId", entry."tableCode", entry.ref, entry.kind,
       entry."balanceChangeCents", entry."debtChangeCents", entry."sittingRef");

    IF entry.kind = 'cashOut' THEN
      PERFORM public.saved_top_up(entry."userId", p_saved_balance_cents);
    END IF;
  END LOOP;
END;
$$;


-- THE WALLET -----------------------------------------------------------------

-- Lends a marker, only to a player who is broke with no money at a table.
CREATE FUNCTION take_marker(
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
      SELECT FROM public.open_sittings
      WHERE open_sittings.user_id = wallets.user_id
    );

  RETURN QUERY
  SELECT * FROM public.read_movement(p_user_id, 'marker', p_key, p_utc_day, FOUND);
END;
$$;

-- Pays back any part of the debt from the balance.
CREATE FUNCTION repay_debt(
  p_user_id uuid,
  p_key text,
  p_amount_cents bigint,
  p_utc_day text
) RETURNS SETOF wallet_movement
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  PERFORM public.lock_wallets(ARRAY[p_user_id]);

  INSERT INTO public.ledger
    (user_id, table_code, ref, kind, balance_change_cents, debt_change_cents)
  SELECT user_id, 'wallet', p_key, 'repayment', -p_amount_cents, -p_amount_cents
  FROM public.wallets
  WHERE user_id = p_user_id
    AND balance_cents >= p_amount_cents AND debt_cents >= p_amount_cents;

  RETURN QUERY
  SELECT * FROM public.read_movement(
    p_user_id, 'repayment', p_key, p_utc_day, FOUND);
END;
$$;

-- Clears the debt and gives the starting grant again, only while the player is
-- broke and in debt, and once per UTC day, which is the row's ref.
CREATE FUNCTION declare_bankruptcy(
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
      SELECT FROM public.open_sittings
      WHERE open_sittings.user_id = wallets.user_id
    );

  RETURN QUERY
  SELECT * FROM public.read_movement(
    p_user_id, 'bankruptcy', p_utc_day, p_utc_day, FOUND);
END;
$$;

-- What saving an account is worth, for the transaction that saves it: a grant
-- that clears the debt, and the top-up. Nothing unless that transaction has added
-- the account's row.
CREATE FUNCTION saved_grants(
  p_user_id uuid,
  p_account_id uuid,
  p_saved_balance_cents bigint
) RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  PERFORM public.lock_wallets(ARRAY[p_user_id]);

  INSERT INTO public.ledger
    (user_id, table_code, ref, kind, balance_change_cents, debt_change_cents)
  SELECT user_id, 'wallet', 'save-debt', 'grant', 0, -debt_cents
  FROM public.wallets
  WHERE user_id = p_user_id
    AND EXISTS (SELECT FROM public."account" WHERE "id" = p_account_id);

  PERFORM public.saved_top_up(p_user_id, p_saved_balance_cents);
END;
$$;


-- WHAT THE WORKER MAY DO -----------------------------------------------------
-- 0001 closes every later function of aceface_owner's to everyone else. The
-- Worker needs the first two because the others call them with its rights.

GRANT EXECUTE ON FUNCTION
  read_movement(uuid, text, text, text, boolean),
  saved_top_up(uuid, bigint),
  buy_in(uuid, text, text),
  refund(uuid, text, text, bigint),
  record_entries(jsonb, bigint),
  take_marker(uuid, text, text, bigint, bigint),
  repay_debt(uuid, text, bigint, text),
  declare_bankruptcy(uuid, text, bigint, bigint),
  saved_grants(uuid, uuid, bigint)
TO aceface_worker;
