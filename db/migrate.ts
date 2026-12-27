import { fileURLToPath } from "node:url";

import { runner } from "node-pg-migrate";

const MIGRATIONS_FOLDER = fileURLToPath(new URL("migrations", import.meta.url));

export async function migrate(
  databaseUrl: string,
  folder = MIGRATIONS_FOLDER,
): Promise<void> {
  await runner({
    databaseUrl,
    dir: folder,
    migrationsTable: "pgmigrations",
    direction: "up",
    // Previews share a database, so it can have another branch's migrations.
    checkOrder: false,
    advisoryLockMode: "wait",
    log: () => {},
  });
}
