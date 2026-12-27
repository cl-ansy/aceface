import { readFile } from "node:fs/promises";

import { DEV_DATABASE, OWNER, WORKER } from "./local.ts";
import { ADMIN_URL, adminUrl, withClient } from "./server.ts";

// Every new database is a copy of this one, so what roles.sql grants on a
// database's schema reaches the dev database and the tests'.
const TEMPLATE_DATABASE = "template1";

await withClient(ADMIN_URL, async (admin) => {
  const roles = await admin.query("SELECT FROM pg_roles WHERE rolname = $1", [
    OWNER.user,
  ]);
  if (roles.rowCount === 0) {
    const rolesSql = await readFile(
      new URL("roles.sql", import.meta.url),
      "utf8",
    );
    await withClient(adminUrl(TEMPLATE_DATABASE), (template) =>
      template.query(rolesSql),
    );
  }
  for (const { user, password } of [OWNER, WORKER]) {
    await admin.query(`ALTER ROLE ${user} PASSWORD '${password}'`);
  }

  const databases = await admin.query(
    "SELECT FROM pg_database WHERE datname = $1",
    [DEV_DATABASE],
  );
  if (databases.rowCount === 0) {
    await admin.query(`CREATE DATABASE ${DEV_DATABASE}`);
  }
});
