import { migrate } from "./migrate.ts";
import { withClient } from "./server.ts";

/** Drops everything the URL's login owns in the database, then migrates it again. */
export async function resetDatabase(ownerUrl: string): Promise<void> {
  // The login keeps its rights on the schema, since the admin granted them and
  // only the admin can take them back.
  await withClient(ownerUrl, (owner) =>
    owner.query("DROP OWNED BY CURRENT_USER"),
  );
  await migrate(ownerUrl);
}
