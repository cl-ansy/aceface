-- Making a table, as one function, so it takes one trip.
--
-- It takes its locks in statements of their own before it checks anything, for
-- the reason 0002 gives and under the same conditions: VOLATILE and READ
-- COMMITTED. It runs with the Worker's own rights, and the limits and the time
-- are arguments, as in 0003.
--
-- The other writes to live_tables have no function, since each is one statement
-- on one row. When a visit and a removal meet, the second waits for the first and
-- then checks its WHERE again, so the visit keeps the table or finds none.


-- Makes a table with the code the caller drew. The outcome is one of these:
--   'made', with p_code
--   'repeat', with the code of the table this request made before
--   'tooManyTables', past the player's limit for a day or the IP's
--   'codeTaken', when the caller has to draw another
-- table_code is null for the last two.
CREATE FUNCTION create_table(
  p_code text,
  p_creator_id uuid,
  p_ip text,
  p_idempotency_key uuid,
  p_name text,
  p_now timestamptz,
  p_max_per_player_day integer,
  p_max_per_ip_day integer,
  OUT outcome text,
  OUT table_code text
)
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  -- In hours, since a day has 23 or 25 of them when clocks change.
  day_ago timestamptz := p_now - interval '24 hours';
BEGIN
  -- 0003 has 1 to 3. Always the player first, or two calls could each wait for
  -- the other.
  PERFORM pg_advisory_xact_lock(4, hashtext(p_creator_id::text));
  PERFORM pg_advisory_xact_lock(5, hashtext(p_ip));

  -- A table nobody has opened has no object to remove it. Nothing under a day
  -- old may go, since the limits count these rows.
  DELETE FROM public.live_tables
  WHERE last_visit_at IS NULL AND created_at <= day_ago;

  -- Before the limits and the code, or a repeat past a limit would be refused,
  -- and one that drew a taken code would try again.
  SELECT code INTO table_code FROM public.live_tables
  WHERE creator_id = p_creator_id AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    outcome := 'repeat';
    RETURN;
  END IF;

  IF (
      SELECT count(*) FROM public.live_tables
      WHERE creator_id = p_creator_id AND created_at > day_ago
    ) >= p_max_per_player_day
    OR (
      SELECT count(*) FROM public.live_tables
      WHERE ip = p_ip AND created_at > day_ago
    ) >= p_max_per_ip_day
  THEN
    outcome := 'tooManyTables';
    RETURN;
  END IF;

  -- Two players can draw one code at once. The second waits here for the first.
  INSERT INTO public.live_tables
    (code, creator_id, ip, idempotency_key, name, created_at)
  VALUES (p_code, p_creator_id, p_ip, p_idempotency_key, p_name, p_now)
  ON CONFLICT (code) DO NOTHING
  RETURNING code INTO table_code;
  outcome := CASE WHEN FOUND THEN 'made' ELSE 'codeTaken' END;
END;
$$;


-- WHAT THE WORKER MAY DO -----------------------------------------------------
-- 0001 closes every later function of aceface_owner's to everyone else.

GRANT EXECUTE ON FUNCTION
  create_table(text, uuid, text, uuid, text, timestamptz, integer, integer)
TO aceface_worker;
