import { resetDatabase } from "./reset.ts";

// The only variable this reads, so production's URL can't reach it.
const URL_VARIABLE = "PREVIEW_MIGRATION_DATABASE_URL";

const url = process.env[URL_VARIABLE];
if (url) {
  await resetDatabase(url);
  process.stdout.write("The preview database is empty and migrated\n");
} else {
  process.stderr.write(`${URL_VARIABLE} is not set\n`);
  process.exitCode = 1;
}
