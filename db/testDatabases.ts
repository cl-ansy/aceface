import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

import { runner } from "node-pg-migrate";
import type { TestProject } from "vitest/node";

import { databaseUrl, WORKER } from "./local.ts";
import { ADMIN_URL, ownerUrl, withClient } from "./server.ts";

declare module "vitest" {
  interface ProvidedContext {
    postgresTemplate: string;
  }
}

function uniqueName(prefix: string): string {
  return `${prefix}_${randomBytes(4).toString("hex")}`;
}

/** Migrates a database for this run's test files to copy, and drops it and the copies at the end. */
export default async function setUpTemplate({ provide }: TestProject) {
  const template = uniqueName("aceface_test");
  try {
    await withClient(ADMIN_URL, (admin) =>
      admin.query(`CREATE DATABASE ${template}`),
    );
  } catch (error) {
    throw new Error(
      "The Worker's tests need a Postgres server. Run `pnpm db:up` first.",
      { cause: error },
    );
  }
  await runner({
    databaseUrl: ownerUrl(template),
    dir: fileURLToPath(new URL("migrations", import.meta.url)),
    migrationsTable: "pgmigrations",
    direction: "up",
    log: () => {},
  });
  provide("postgresTemplate", template);

  return () =>
    withClient(ADMIN_URL, async (admin) => {
      const { rows } = await admin.query<{ datname: string }>(
        "SELECT datname FROM pg_database WHERE starts_with(datname, $1)",
        [template],
      );
      for (const { datname } of rows) {
        await admin.query(`DROP DATABASE ${datname} WITH (FORCE)`);
      }
    });
}

/** The Worker's URL to a new copy of the template. */
export async function copyTemplate(template: string): Promise<string> {
  const database = uniqueName(template);
  await withClient(ADMIN_URL, (admin) =>
    admin.query(`CREATE DATABASE ${database} TEMPLATE ${template}`),
  );
  return databaseUrl(ADMIN_URL, WORKER, database);
}
