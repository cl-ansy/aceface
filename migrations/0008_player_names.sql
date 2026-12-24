alter table "user" add column "username" text;

create unique index "user_username_uidx" on "user" ("username");

-- Every guest until now was named this. Each row gets a number of its own.
UPDATE "user"
SET "name" = printf('Guest %04d', abs(random() % 10000))
WHERE "name" = 'Anonymous';
