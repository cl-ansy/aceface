-- 'admin' for whoever may open /admin, and null for everyone else. Nothing in the
-- Worker writes it: the owner gives it by hand, as the README's Accounts section
-- says. The name and the type are those of Better Auth's admin plugin.
ALTER TABLE "user" ADD COLUMN "role" text;
