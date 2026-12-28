import { randomBytes } from "node:crypto";

import type { TestProject } from "vitest/node";

import { migrate } from "./migrate.ts";
import { ADMIN_URL, ownerUrl, withClient, workerUrl } from "./server.ts";

declare module "vitest" {
  interface ProvidedContext {
    postgresTemplate: string;
  }
}

function uniqueName(prefix: string): string {
  return `${prefix}_${randomBytes(4).toString("hex")}`;
}

/** Drops the template and its copies, whose names start with its own. */
async function dropTemplate(template: string): Promise<void> {
  await withClient(ADMIN_URL, async (admin) => {
    const { rows } = await admin.query<{ datname: string }>(
      "SELECT datname FROM pg_database WHERE starts_with(datname, $1)",
      [template],
    );
    for (const { datname } of rows) {
      await admin.query(`DROP DATABASE ${datname} WITH (FORCE)`);
    }
  });
}

/** Migrates a database for this run's test files to copy, and drops it and the copies at the end. */
export default async function setUpTemplate({
  provide,
}: Pick<TestProject, "provide">) {
  const template = uniqueName("aceface_test");
  try {
    await withClient(ADMIN_URL, (admin) =>
      admin.query(`CREATE DATABASE ${template}`),
    );
  } catch (error) {
    throw new Error(
      "The db and worker tests need a Postgres server. Run `pnpm db:up` first.",
      { cause: error },
    );
  }
  // Vitest runs no teardown for a setup that throws.
  try {
    await migrate(ownerUrl(template));
    provide("postgresTemplate", template);
  } catch (error) {
    await dropTemplate(template);
    throw error;
  }

  return () => dropTemplate(template);
}

/** The Worker's URL to a new copy of the template. */
export async function copyTemplate(template: string): Promise<string> {
  const database = uniqueName(template);
  await withClient(ADMIN_URL, (admin) =>
    admin.query(`CREATE DATABASE ${database} TEMPLATE ${template}`),
  );
  return workerUrl(database);
}
