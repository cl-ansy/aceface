-- Lobbies, which each hold a set of tables and the people around them.
--
-- place_in_lobby and close_lobby take one lock per deployment, in a statement of
-- its own before they check anything, for the reason 0002 gives and under the
-- same conditions: VOLATILE and READ COMMITTED. They run with the Worker's own
-- rights, and the limits, the codes and the time are arguments, as in 0004.
--
-- The other writes to lobbies have no function, since each is one statement on
-- one row. When a visit and a close meet, the second waits for the first and
-- then checks its WHERE again, so the visit keeps the lobby or finds none.


-- The lobbies that are open. Previews share this database and each has objects
-- of its own, so whatever reads or writes a lobby names its deployment too.
CREATE TABLE lobbies (
  code text PRIMARY KEY,
  -- An object id, which no other deployment can have.
  deployment text NOT NULL,
  -- What the lobby's object last said, with those placed since. It steers who
  -- goes where, and only the object knows whether the lobby is full.
  people smallint NOT NULL DEFAULT 0,
  free_seats smallint NOT NULL,
  opened_at timestamptz NOT NULL,
  last_visit_at timestamptz NOT NULL,
  -- When its object last said how it is, or null before it ever has.
  reported_at timestamptz
);

-- Who has been to each lobby and its tables, so a change to a player's wallet or
-- name can be sent everywhere they may have open.
CREATE TABLE lobby_visits (
  user_id uuid NOT NULL REFERENCES "user" ("id"),
  -- The lobby's code for the lobby itself, or a table's name.
  object_name text NOT NULL,
  lobby_code text NOT NULL REFERENCES lobbies (code) ON DELETE CASCADE,
  PRIMARY KEY (user_id, object_name)
);

CREATE INDEX lobby_visits_lobby_code_idx ON lobby_visits (lobby_code);


-- Picks a lobby for a player on their way in, or opens one, and notes the visit.
-- It also opens one ahead of need when free seats run low. In order, it's the
-- lobby they asked for, the one where they have money at a table, the fullest
-- with room, or a new one. lobby_code is null, with nothing changed, when it had
-- to open one and p_new_code is taken, so the caller has to draw another.
--
-- A lobby closes itself from its object, so one whose object never started or
-- has stopped would stay for good. Each placing takes away those that have said
-- nothing and been sent nobody since p_lost_before, on the terms close_lobby has,
-- and never one where someone has money at a table.
--
-- p_refused: the lobbies whose objects have turned this player away
-- p_fill: how many people stop a lobby getting any who didn't ask for it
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
  OUT has_seat boolean
)
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  is_new boolean;
  lost_code text;
BEGIN
  -- 0003 has 1 to 3, and 0004 has 4 and 5.
  PERFORM pg_advisory_xact_lock(6, hashtext(p_deployment));

  -- The one they asked for is picked whatever its count says. After a deploy
  -- that's still high while everyone comes back.
  SELECT lobbies.code, sittings.are_here INTO lobby_code, has_seat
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
      OR (lobbies.people < p_fill AND lobbies.free_seats > 0)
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
    WHERE deployment = p_deployment AND people < p_fill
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
    WHERE deployment = p_deployment AND last_visit_at < p_lost_before
    ORDER BY last_visit_at, code
  LOOP
    DELETE FROM public.lobbies
    WHERE code = lost_code
      AND last_visit_at < p_lost_before
      AND (reported_at IS NULL OR reported_at < p_lost_before)
      AND NOT EXISTS (
        SELECT FROM public.open_sittings
        WHERE starts_with(table_code, lost_code || '-')
      )
      AND (
        SELECT coalesce(sum(others.free_seats), 0) FROM public.lobbies AS others
        WHERE others.deployment = p_deployment AND others.code <> lost_code
          AND others.people < p_fill
      ) >= p_low_seats;
  END LOOP;
END;
$$;

-- Closes a lobby that's been empty since p_empty_since, and says whether it did.
-- It stays when someone has been sent there since, or when the others would have
-- too few free seats without it, so the last one never closes.
CREATE FUNCTION close_lobby(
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
      SELECT coalesce(sum(others.free_seats), 0) FROM public.lobbies AS others
      WHERE others.deployment = p_deployment AND others.code <> p_code
        AND others.people < p_fill
    ) >= p_low_seats;
  RETURN FOUND;
END;
$$;


-- WHAT THE WORKER MAY DO -----------------------------------------------------
-- 0001 closes every later function of aceface_owner's to everyone else.

-- Deleting a lobby takes its visits along without a grant for them.
GRANT SELECT, INSERT, DELETE ON lobbies TO aceface_worker;
GRANT UPDATE (people, free_seats, last_visit_at, reported_at) ON lobbies
  TO aceface_worker;
GRANT SELECT, INSERT ON lobby_visits TO aceface_worker;
GRANT EXECUTE ON FUNCTION
  place_in_lobby(text, uuid, text, text[], text, integer, integer, integer,
    timestamptz, timestamptz),
  close_lobby(text, text, timestamptz, integer, integer)
TO aceface_worker;
