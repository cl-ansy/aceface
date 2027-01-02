-- What an admin can change about a player: their credits, and whether they're banned.

-- Null is not banned. The name and the type are those of Better Auth's admin plugin.
ALTER TABLE "user" ADD COLUMN "banned" boolean;

-- What an adjustment gave, or took when it's negative. Null for every other change.
ALTER TABLE admin_changes ADD COLUMN cents bigint;

-- An adjustment is credits an admin gave or took.
ALTER TABLE ledger
  DROP CONSTRAINT ledger_kind_check,
  DROP CONSTRAINT ledger_signs_check,
  ADD CONSTRAINT ledger_kind_check CHECK (kind IN (
    'grant', 'marker', 'repayment', 'bankruptcy', 'adjustment',
    'buyIn', 'refund', 'earlyCashOut', 'cashOut'
  )),
  ADD CONSTRAINT ledger_signs_check CHECK (CASE kind
    WHEN 'grant' THEN balance_change_cents >= 0 AND debt_change_cents <= 0
    WHEN 'adjustment' THEN balance_change_cents <> 0 AND debt_change_cents = 0
    -- One lent at a seat adds only debt, since the chips are already there.
    WHEN 'marker' THEN debt_change_cents > 0
      AND balance_change_cents
        = CASE WHEN table_session_id IS NULL THEN debt_change_cents ELSE 0 END
    WHEN 'repayment' THEN balance_change_cents < 0
      AND debt_change_cents = balance_change_cents
    WHEN 'bankruptcy' THEN balance_change_cents > 0 AND debt_change_cents < 0
    WHEN 'buyIn' THEN balance_change_cents <= 0 AND debt_change_cents = 0
    ELSE balance_change_cents >= 0 AND debt_change_cents = 0
  END);

-- Gives credits or takes them, with the admin's row in the record, while no table
-- has money of the player's. It can't take more than the balance.
CREATE FUNCTION adjust_balance(
  p_user_id uuid,
  p_key text,
  p_cents bigint,
  p_utc_day text,
  p_admin_id uuid,
  p_reason text
) RETURNS SETOF wallet_movement
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  is_applied boolean;
BEGIN
  PERFORM public.lock_wallets(ARRAY[p_user_id]);

  INSERT INTO public.ledger
    (user_id, table_code, ref, kind, balance_change_cents, debt_change_cents)
  SELECT user_id, 'wallet', p_key, 'adjustment', p_cents, 0
  FROM public.wallets
  WHERE user_id = p_user_id AND balance_cents + p_cents >= 0
    AND NOT EXISTS (
      SELECT FROM public.table_sessions
      WHERE table_sessions.user_id = wallets.user_id AND closed_at IS NULL
    );
  is_applied := FOUND;

  IF is_applied THEN
    INSERT INTO public.admin_changes (admin_id, action, target, reason, cents)
    VALUES (p_admin_id, 'adjustCredits', p_user_id::text, p_reason, p_cents);
  END IF;

  RETURN QUERY
  SELECT * FROM public.read_movement(
    p_user_id, 'adjustment', p_key, p_utc_day, is_applied);
END;
$$;

GRANT EXECUTE ON FUNCTION
  adjust_balance(uuid, text, bigint, text, uuid, text) TO aceface_worker;

-- 0009's, but it takes nothing from a banned player.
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
      SELECT FROM public."user" WHERE "id" = p_user_id AND "banned"
    )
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
