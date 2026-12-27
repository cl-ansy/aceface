import { Client } from "pg";

import { PREVIEW_BRANCH_ID } from "../cloudflare.resources.ts";
import { OWNER } from "./local.ts";
import { migrate } from "./migrate.ts";
import { withClient } from "./server.ts";

export const PREVIEW_OWNER = `${OWNER.user}.${PREVIEW_BRANCH_ID}`;

export function isPreviewOwnerUrl(url: string): boolean {
  // The user pg would sign in as, since a URL's query can name another one.
  return new Client(url).user === PREVIEW_OWNER;
}

/** Drops everything the URL's login owns in the database, then migrates it again. */
export async function resetDatabase(ownerUrl: string): Promise<void> {
  // The login keeps its rights on the schema, since the admin granted them and
  // only the admin can take them back.
  await withClient(ownerUrl, (owner) =>
    owner.query("DROP OWNED BY CURRENT_USER"),
  );
  await migrate(ownerUrl);
}
