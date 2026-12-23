import { exports, waitUntil } from "cloudflare:workers";

import { visitedTables } from "./tableCodes.ts";
import type { TableObject } from "./tableObject.ts";
import { MAIN_TABLE } from "./tables.ts";

/** How long to wait before asking a table that failed again. They fit in the 30 seconds a response's waitUntil has. */
const RETRY_WAITS_MS: ReadonlyArray<number> = [1000, 4000, 10_000];

type Tell = (table: DurableObjectStub<TableObject>) => Promise<void>;

/** Tells every table a player can have a page open at something about them, without holding up the response. A table that's telling the others leaves itself out. */
export function tellTables(
  db: D1Database,
  userId: string,
  tell: Tell,
  teller: string | null = null,
): void {
  const tellAll = (names: ReadonlyArray<string>) =>
    Promise.all(
      names.flatMap((name) =>
        name === teller
          ? []
          : [withRetries(() => tell(exports.TableObject.getByName(name)))],
      ),
    );
  waitUntil(
    Promise.all([
      tellAll([MAIN_TABLE]),
      withRetries(async () => visitedTables(db, userId)).then((names) =>
        tellAll(names ?? []),
      ),
    ]),
  );
}

/** What it answers in the end, or null once every try has failed. */
async function withRetries<Result>(
  attempt: () => Promise<Result>,
): Promise<Result | null> {
  for (const waitMs of RETRY_WAITS_MS) {
    try {
      return await attempt();
    } catch {
      await new Promise((resolve) => {
        setTimeout(resolve, waitMs);
      });
    }
  }
  try {
    return await attempt();
  } catch (error) {
    console.error(error);
    return null;
  }
}
