import { fileURLToPath } from "node:url";

import { runner } from "node-pg-migrate";

export async function migrate(databaseUrl: string): Promise<void> {
  await runner({
    databaseUrl,
    dir: fileURLToPath(new URL("migrations", import.meta.url)),
    migrationsTable: "pgmigrations",
    direction: "up",
    log: () => {},
  });
}
