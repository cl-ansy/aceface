import { exports, waitUntil } from "cloudflare:workers";

import type { TableObject } from "./tableObject.ts";
import { TABLE_NAMES } from "./tables.ts";

/** How long to wait before asking a table that failed again. They fit in the 30 seconds a response's waitUntil has. */
const RETRY_WAITS_MS: ReadonlyArray<number> = [1000, 4000, 10_000];

type Tell = (table: DurableObjectStub<TableObject>) => Promise<void>;

/** Tells every table something about a player, without holding up the response. */
export function tellTables(tell: Tell): void {
  waitUntil(Promise.all(TABLE_NAMES.map((name) => tellTable(name, tell))));
}

async function tellTable(tableName: string, tell: Tell): Promise<void> {
  const attempt = () => tell(exports.TableObject.getByName(tableName));
  for (const waitMs of RETRY_WAITS_MS) {
    try {
      await attempt();
      return;
    } catch {
      await new Promise((resolve) => {
        setTimeout(resolve, waitMs);
      });
    }
  }
  try {
    await attempt();
  } catch (error) {
    console.error(error);
  }
}
