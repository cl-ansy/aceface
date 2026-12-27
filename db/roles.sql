-- The two logins, made once per database by its admin, before the first migration.
-- Their passwords are set where they're made and never written here.

-- Runs migrations and owns everything in the schema.
CREATE ROLE aceface_owner LOGIN;

-- What the Worker connects as, through Hyperdrive.
CREATE ROLE aceface_worker LOGIN;

GRANT USAGE, CREATE ON SCHEMA public TO aceface_owner;
GRANT USAGE ON SCHEMA public TO aceface_worker;
