-- Lobbies a player hosts, with a name and tables of their own choosing. Nobody is
-- placed in one: it's reached by its code or from the list. It stays until it has
-- been empty for a day, whatever the public ones have free, and its seats never
-- count for theirs.
--
-- create_lobby takes its locks in statements of their own before it checks
-- anything, for the reason 0002 gives and under the same conditions: VOLATILE and
-- READ COMMITTED. It runs with the Worker's own rights, and the limits, the code
-- and the time are arguments, as in 0004.
--
-- It doesn't take the deployment's lock, which 0005 has, since a new hosted lobby
-- changes nothing for the public ones. Its insert is the last thing it does and
-- the only one that can meet a placing, when both drew one code. Whichever comes
-- second waits, and the first never waits for it.


-- All null for a public lobby, whose tables are in the Worker's config.
ALTER TABLE lobbies
  ADD COLUMN host_id uuid REFERENCES "user" ("id"),
  ADD COLUMN host_ip text,
  -- The key the request to make it came with, so a repeat finds the same lobby.
  ADD COLUMN request_key uuid,
  -- Null too when its host gave it none.
  ADD COLUMN name text,
  -- One entry for each table, so two blackjack tables are two entries.
  ADD COLUMN games text[],
  -- Also finds a host's lobbies, to count today's.
  ADD CONSTRAINT lobbies_request_key UNIQUE (host_id, request_key),
  ADD CONSTRAINT lobbies_host_check CHECK (
    num_nonnulls(host_id, host_ip, request_key, games) IN (0, 4)
    AND (name IS NULL OR host_id IS NOT NULL)
  );


-- Makes a hosted lobby with the code the caller drew. The outcome is one of these:
--   'made', with p_code
--   'repeat', with the code of the lobby this request made before
--   'notSaved', for a guest
--   'tooManyLobbies', past the host's limit for a day or the IP's
--   'codeTaken', when the caller has to draw another
-- lobby_code is null for the last three.
CREATE FUNCTION create_lobby(
  p_deployment text,
  p_code text,
  p_host_id uuid,
  p_host_ip text,
  p_request_key uuid,
  p_name text,
  p_games text[],
  p_free_seats integer,
  p_now timestamptz,
  p_max_per_host_day integer,
  p_max_per_ip_day integer,
  OUT outcome text,
  OUT lobby_code text
)
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  -- In hours, since a day has 23 or 25 of them when clocks change.
  day_ago timestamptz := p_now - interval '24 hours';
BEGIN
  -- 0003 has 1 to 3, 0004 has 4 and 5, and 0005 has 6. Always the host first, or
  -- two calls could each wait for the other.
  PERFORM pg_advisory_xact_lock(7, hashtext(p_host_id::text));
  PERFORM pg_advisory_xact_lock(8, hashtext(p_host_ip));

  PERFORM FROM public."user" WHERE "id" = p_host_id AND "isAnonymous" = false;
  IF NOT FOUND THEN
    outcome := 'notSaved';
    RETURN;
  END IF;

  -- Before the limits and the code, or a repeat past a limit would be refused,
  -- and one that drew a taken code would try again.
  SELECT code INTO lobby_code FROM public.lobbies
  WHERE host_id = p_host_id AND request_key = p_request_key;
  IF FOUND THEN
    outcome := 'repeat';
    RETURN;
  END IF;

  -- No hosted lobby goes before it's a day old, so counting the rows is enough.
  IF (
      SELECT count(*) FROM public.lobbies
      WHERE host_id = p_host_id AND opened_at > day_ago
    ) >= p_max_per_host_day
    OR (
      SELECT count(*) FROM public.lobbies
      WHERE host_ip = p_host_ip AND opened_at > day_ago
    ) >= p_max_per_ip_day
  THEN
    outcome := 'tooManyLobbies';
    RETURN;
  END IF;

  -- Two players can draw one code at once. The second waits here for the first.
  INSERT INTO public.lobbies
    (code, deployment, free_seats, opened_at, last_visit_at, host_id, host_ip,
      request_key, name, games)
  VALUES (p_code, p_deployment, p_free_seats, p_now, p_now, p_host_id, p_host_ip,
    p_request_key, p_name, p_games)
  ON CONFLICT (code) DO NOTHING
  RETURNING code INTO lobby_code;
  outcome := CASE WHEN FOUND THEN 'made' ELSE 'codeTaken' END;
END;
$$;


-- 0005's, which also gives the lobby's games, null for a public one. A hosted
-- lobby is picked only when it's asked for or has the player's money, and its
-- free seats aren't counted.
--
-- One that has said nothing and been sent nobody goes a day after p_lost_before,
-- whatever the others have free. That's how one that nobody ever opened goes too.
--
-- A new OUT column needs the function dropped. Code that calls the old one sends
-- the same arguments, and ignores a column it doesn't know.
DROP FUNCTION place_in_lobby(text, uuid, text, text[], text, integer, integer,
  integer, timestamptz, timestamptz);

CREATE FUNCTION place_in_lobby(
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
  SELECT lobbies.code, sittings.are_here, lobbies.games
  INTO lobby_code, has_seat, games
  FROM public.lobbies
  CROSS JOIN LATERAL (
    -- With the dash, since a table a player made can have a lobby's code.
    SELECT EXISTS (
      SELECT FROM public.open_sittings
      WHERE open_sittings.user_id = p_user_id
        AND starts_with(open_sittings.table_code, lobbies.code || '-')
    ) AS are_here
  ) AS sittings
  WHERE lobbies.deployment = p_deployment
    AND lobbies.code <> ALL (p_refused)
    AND (
      lobbies.code = p_wanted
      OR sittings.are_here
      OR (
        lobbies.host_id IS NULL AND lobbies.people < p_fill
        AND lobbies.free_seats > 0
      )
    )
  ORDER BY lobbies.code IS NOT DISTINCT FROM p_wanted DESC,
    sittings.are_here DESC, lobbies.people DESC, lobbies.opened_at, lobbies.code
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
        SELECT FROM public.open_sittings
        WHERE starts_with(table_code, lost_code || '-')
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

-- 0005's, but a hosted lobby closes whatever the others have free, and its seats
-- don't count towards theirs.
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
-- 0001 closes every later function of aceface_owner's to everyone else. 0005 lets
-- the Worker read and insert whole lobbies. It gets no UPDATE on the new columns,
-- since nothing changes them, and close_lobby keeps the grant it has.

GRANT EXECUTE ON FUNCTION
  create_lobby(text, text, uuid, text, uuid, text, text[], integer, timestamptz,
    integer, integer),
  place_in_lobby(text, uuid, text, text[], text, integer, integer, integer,
    timestamptz, timestamptz)
TO aceface_worker;
