-- What admins have changed from /admin, and why. The Worker can only read it and add
-- to it, so nothing it does rewrites the record.
CREATE TABLE admin_changes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  admin_id uuid NOT NULL REFERENCES "user" ("id"),
  action text NOT NULL,
  -- A lobby's code, a table's name or a player's id.
  target text NOT NULL,
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  -- What the action and the target don't say, such as a lobby's old and new name.
  detail text
);

GRANT SELECT, INSERT ON admin_changes TO aceface_worker;
GRANT UPDATE (name) ON lobbies TO aceface_worker;
