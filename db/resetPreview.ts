import { isPreviewOwnerUrl, PREVIEW_OWNER, resetDatabase } from "./reset.ts";

const URL_VARIABLE = "PREVIEW_MIGRATION_DATABASE_URL";

function refuse(reason: string) {
  process.stderr.write(`${URL_VARIABLE} ${reason}\n`);
  process.exitCode = 1;
}

const url = process.env[URL_VARIABLE];
if (!url) {
  refuse("is not set");
} else if (isPreviewOwnerUrl(url)) {
  await resetDatabase(url);
  process.stdout.write("The preview database is empty and migrated\n");
} else {
  refuse(`has to sign in as ${PREVIEW_OWNER}, so nothing was dropped`);
}
