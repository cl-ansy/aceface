import { randomBytes } from "node:crypto";

import { afterEach, beforeEach, expect, test } from "vitest";

import { migrate } from "./migrate.ts";
import { isPreviewOwnerUrl, resetDatabase } from "./reset.ts";
import { ADMIN_URL, ownerUrl, withClient, workerUrl } from "./server.ts";

let database: string;

beforeEach(async () => {
  database = `aceface_reset_${randomBytes(4).toString("hex")}`;
  await withClient(ADMIN_URL, (admin) =>
    admin.query(`CREATE DATABASE ${database}`),
  );
  await migrate(ownerUrl(database));
});

afterEach(() =>
  withClient(ADMIN_URL, (admin) =>
    admin.query(`DROP DATABASE ${database} WITH (FORCE)`),
  ),
);

test("leaves no rows, for the Worker to read", async () => {
  await withClient(workerUrl(database), (worker) =>
    worker.query(
      "INSERT INTO email_sends (inbox, ip, sent_at) VALUES ('ann@example.com', '192.0.2.1', now())",
    ),
  );

  await resetDatabase(ownerUrl(database));

  const { rows } = await withClient(workerUrl(database), (worker) =>
    worker.query("SELECT FROM email_sends"),
  );
  expect(rows).toEqual([]);
});

test("drops what a migration no longer here made", async () => {
  await withClient(ownerUrl(database), (owner) =>
    owner.query(`
      CREATE TYPE dropped_later AS ENUM ('one');
      CREATE TABLE also_dropped_later (value dropped_later);
      INSERT INTO pgmigrations (name, run_on) VALUES ('0000_dropped_later', now());
    `),
  );

  await resetDatabase(ownerUrl(database));

  const { rows } = await withClient(ownerUrl(database), (owner) =>
    owner.query(`
      SELECT to_regtype('dropped_later') AS type,
        to_regclass('also_dropped_later') AS table,
        (SELECT count(*)::integer FROM pgmigrations WHERE name = '0000_dropped_later') AS migrations
    `),
  );
  expect(rows).toEqual([{ type: null, table: null, migrations: 0 }]);
});

test("takes the preview owner's URL", () => {
  expect(
    isPreviewOwnerUrl(
      "postgres://aceface_owner.v1ozemm2j5k3:a-password@db.example.com/aceface",
    ),
  ).toBe(true);
});

test.each([
  "postgres://aceface_owner.production:a-password@db.example.com/aceface",
  "postgres://aceface_owner:a-password@db.example.com/aceface",
  "postgres://aceface_worker.v1ozemm2j5k3:a-password@db.example.com/aceface",
  "postgres://aceface_owner.v1ozemm2j5k3:a-password@db.example.com/aceface?user=aceface_owner.production",
])("refuses another login's URL, %s", (url) => {
  expect(isPreviewOwnerUrl(url)).toBe(false);
});
