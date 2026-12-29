-- 0006's, but a lobby stays while someone has money at one of its tables, as it
-- does in place_in_lobby. Its object asks the tables it has heard from, and one
-- it never heard from can have a player seated. The way back to a seat is a 404
-- once the lobby is gone. The object asks again at each look, so the lobby closes
-- after the sitting's cashOut. The arguments and the answer are 0006's, so the
-- Worker from before this can go on calling it, and it keeps its grant.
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
      SELECT FROM public.open_sittings
      WHERE starts_with(table_code, p_code || '-')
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
