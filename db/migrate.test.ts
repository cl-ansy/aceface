import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, expect, test } from "vitest";

import { migrate } from "./migrate.ts";
import { ADMIN_URL, ownerUrl, withClient } from "./server.ts";

let database: string;
let folders: Array<string>;

beforeEach(async () => {
  folders = [];
  database = `aceface_migrate_${randomBytes(4).toString("hex")}`;
  await withClient(ADMIN_URL, (admin) =>
    admin.query(`CREATE DATABASE ${database}`),
  );
});

afterEach(async () => {
  await withClient(ADMIN_URL, (admin) =>
    admin.query(`DROP DATABASE ${database} WITH (FORCE)`),
  );
  await Promise.all(folders.map((folder) => rm(folder, { recursive: true })));
});

/** A branch's migrations, each of which makes a table with its own name. */
async function branchFolder(...names: ReadonlyArray<string>): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), "aceface-migrations-"));
  folders.push(folder);
  await Promise.all(
    names.map((name) =>
      writeFile(path.join(folder, `${name}.sql`), `CREATE TABLE "${name}" ();`),
    ),
  );
  return folder;
}

async function tableNames(): Promise<Array<string>> {
  const { rows } = await withClient(ownerUrl(database), (owner) =>
    owner.query<{ name: string }>(
      "SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'pgmigrations' ORDER BY tablename",
    ),
  );
  return rows.map(({ name }) => name);
}

test("applies a branch's migration after another branch's of the same number", async () => {
  await migrate(ownerUrl(database), await branchFolder("0001_base", "0002_a"));

  await migrate(ownerUrl(database), await branchFolder("0001_base", "0002_b"));

  expect(await tableNames()).toEqual(["0001_base", "0002_a", "0002_b"]);
});

test("applies a migration numbered below one already applied", async () => {
  await migrate(ownerUrl(database), await branchFolder("0001_base", "0003_b"));

  await migrate(
    ownerUrl(database),
    await branchFolder("0001_base", "0002_a", "0003_b"),
  );

  expect(await tableNames()).toEqual(["0001_base", "0002_a", "0003_b"]);
});
