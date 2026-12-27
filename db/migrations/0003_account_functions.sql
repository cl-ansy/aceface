-- Each account write that depends on a check, as one function, so it takes one
-- trip.
--
-- Every one of them takes its lock in a statement of its own before it checks
-- anything, for the reason 0002 gives and under the same conditions: VOLATILE
-- and READ COMMITTED.
--
-- They run with the Worker's own rights. The Worker hashes what needs it, so no
-- password or link's token gets here. The limits and the time are arguments,
-- since the Worker has the numbers and its tests set the clock.


-- PASSWORDS ------------------------------------------------------------------
-- These lock the user's row. One that needs the wallet too locks that first, the
-- order the movements have: changing a wallet twice in one transaction makes
-- Postgres check its user again, which takes a lock on that row.
--
-- That order needs a wallet to lock. With none, a save has only the user's row,
-- and a wallet opened just then is locked after it, which can deadlock with a
-- movement. So the caller opens the wallet before a save.

-- Does what a link is for: 'save' turns a guest into a saved player, with no
-- debt and a low balance topped up, and 'reset' gives a saved one a new password.
-- Either way they lose every session but the one given, their other links for the
-- same thing and the guesses at their old password. False, with nothing changed,
-- when the link is used or its guest has been saved. An email that another
-- account has fails on user_email_key.
CREATE FUNCTION finish_link(
  p_purpose text,
  p_user_id uuid,
  p_email text,
  p_token_hash text,
  p_password_hash text,
  p_kept_session_token text,
  p_now timestamptz,
  p_saved_balance_cents bigint
) RETURNS boolean
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  link_value text;
  new_account_id uuid;
BEGIN
  IF p_purpose = 'save' THEN
    PERFORM public.lock_wallets(ARRAY[p_user_id]);
  END IF;
  -- Not NO KEY, since a new email needs the whole lock. Asking for the rest of
  -- it later could deadlock with a transaction that has added a session.
  PERFORM FROM public."user" WHERE "id" = p_user_id FOR UPDATE;

  SELECT "value" INTO link_value
  FROM public."verification" WHERE "identifier" = p_token_hash;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  INSERT INTO public."account"
    ("accountId", "providerId", "userId", "password", "createdAt", "updatedAt")
  SELECT "id", 'credential', "id", p_password_hash, p_now, p_now
  FROM public."user"
  WHERE "id" = p_user_id AND "isAnonymous" = (p_purpose = 'save')
  RETURNING "id" INTO new_account_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  DELETE FROM public."account"
  WHERE "userId" = p_user_id AND "providerId" = 'credential'
    AND "id" <> new_account_id;

  UPDATE public."user"
  SET "email" = p_email, "emailVerified" = true, "isAnonymous" = false,
      "updatedAt" = p_now
  WHERE "id" = p_user_id;

  DELETE FROM public."session"
  WHERE "userId" = p_user_id AND "token" <> p_kept_session_token;

  DELETE FROM public.password_guesses WHERE email = p_email;

  DELETE FROM public."verification" WHERE "value" = link_value;

  IF p_purpose = 'save' THEN
    PERFORM public.saved_grants(
      p_user_id, new_account_id, p_saved_balance_cents);
  END IF;

  RETURN true;
END;
$$;

-- Changes a password, and ends every session but the one given and the reset
-- links already sent. False, with nothing changed, when the old hash is no
-- longer the one stored.
--
-- p_reset_link: what "verification" has as the "value" of a reset link for this
--   player and email
CREATE FUNCTION replace_password(
  p_user_id uuid,
  p_old_hash text,
  p_new_hash text,
  p_kept_session_token text,
  p_reset_link text,
  p_now timestamptz
) RETURNS boolean
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  -- NO KEY, or it would hold up a new session, whose row points at its user.
  PERFORM FROM public."user" WHERE "id" = p_user_id FOR NO KEY UPDATE;

  UPDATE public."account" SET "password" = p_new_hash, "updatedAt" = p_now
  WHERE "userId" = p_user_id AND "password" = p_old_hash;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  DELETE FROM public."session"
  WHERE "userId" = p_user_id AND "token" <> p_kept_session_token;

  DELETE FROM public."verification" WHERE "value" = p_reset_link;

  RETURN true;
END;
$$;

-- Ends a session that was made with a password that has changed since. False if
-- it did, or if the change already had. A change deletes the sessions it finds,
-- so one is either there for it to delete or is checked here after it.
CREATE FUNCTION keep_session(p_session_token text, p_password_hash text)
RETURNS boolean
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  PERFORM FROM public."user"
  WHERE "id" = (
    SELECT "userId" FROM public."session" WHERE "token" = p_session_token
  )
  FOR NO KEY UPDATE;

  DELETE FROM public."session"
  WHERE "token" = p_session_token
    AND NOT EXISTS (
      SELECT FROM public."account"
      WHERE "account"."userId" = "session"."userId"
        AND "account"."password" = p_password_hash
    );

  RETURN EXISTS (
    SELECT FROM public."session" WHERE "token" = p_session_token
  );
END;
$$;


-- LIMITS ---------------------------------------------------------------------
-- A count has no row to lock, so these take advisory locks, which end with the
-- transaction. The first number says what one is for: 1 for guesses at an email,
-- 2 for guesses from an IP, 3 for emails sent. Two emails or IPs that hash alike
-- only wait for each other.

-- Counts one guess at a password against every limit, or refuses it. True when
-- it's counted.
CREATE FUNCTION reserve_guess(
  p_email text,
  p_ip text,
  p_now timestamptz,
  p_window_seconds integer,
  p_max_per_email_and_ip integer,
  p_max_per_email integer,
  p_max_per_ip integer
) RETURNS boolean
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  -- Always the email first, or two calls could each wait for the other.
  PERFORM pg_advisory_xact_lock(1, hashtext(p_email));
  PERFORM pg_advisory_xact_lock(2, hashtext(p_ip));

  DELETE FROM public.password_guesses
  WHERE guessed_at <= p_now - make_interval(secs => p_window_seconds);

  INSERT INTO public.password_guesses (email, ip, guessed_at)
  SELECT p_email, p_ip, p_now
  WHERE (
      SELECT count(*) FROM public.password_guesses
      WHERE email = p_email AND ip = p_ip
    ) < p_max_per_email_and_ip
    AND (
      SELECT count(*) FROM public.password_guesses WHERE email = p_email
    ) < p_max_per_email
    AND (
      SELECT count(*) FROM public.password_guesses WHERE ip = p_ip
    ) < p_max_per_ip;
  RETURN FOUND;
END;
$$;

-- Counts one email against every limit, or refuses it. Says 'reserved',
-- 'tooManyEmails' for a limit of the inbox's or the IP's, or 'dailyCapReached'
-- for everyone's, which comes first when both are reached.
CREATE FUNCTION reserve_email(
  p_inbox text,
  p_ip text,
  p_now timestamptz,
  p_max_per_inbox_hour integer,
  p_max_per_inbox_day integer,
  p_max_per_ip_day integer,
  p_max_per_day integer
) RETURNS text
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  -- One lock for every call, since one of the limits is everyone's. It covers
  -- the inbox's and the IP's too.
  PERFORM pg_advisory_xact_lock(3, 0);

  -- In hours, since a day has 23 or 25 of them when clocks change.
  DELETE FROM public.email_sends WHERE sent_at <= p_now - interval '24 hours';

  IF (SELECT count(*) FROM public.email_sends) >= p_max_per_day THEN
    RETURN 'dailyCapReached';
  END IF;

  INSERT INTO public.email_sends (inbox, ip, sent_at)
  SELECT p_inbox, p_ip, p_now
  WHERE (
      SELECT count(*) FROM public.email_sends
      WHERE inbox = p_inbox AND sent_at > p_now - interval '1 hour'
    ) < p_max_per_inbox_hour
    AND (
      SELECT count(*) FROM public.email_sends WHERE inbox = p_inbox
    ) < p_max_per_inbox_day
    AND (
      SELECT count(*) FROM public.email_sends WHERE ip = p_ip
    ) < p_max_per_ip_day;
  RETURN CASE WHEN FOUND THEN 'reserved' ELSE 'tooManyEmails' END;
END;
$$;


-- WHAT THE WORKER MAY DO -----------------------------------------------------
-- 0001 closes every later function of aceface_owner's to everyone else.

GRANT EXECUTE ON FUNCTION
  finish_link(text, uuid, text, text, text, text, timestamptz, bigint),
  replace_password(uuid, text, text, text, text, timestamptz),
  keep_session(text, text),
  reserve_guess(text, text, timestamptz, integer, integer, integer, integer),
  reserve_email(text, text, timestamptz, integer, integer, integer, integer)
TO aceface_worker;
