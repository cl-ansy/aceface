import { exports, waitUntil } from "cloudflare:workers";

import { PERMANENT_TABLES } from "../../apiContract.ts";
import { withClient } from "../postgres.ts";
import { visitedTables } from "./tableCodes.ts";
import type { TableObject } from "./tableObject.ts";

/** How long to wait before asking a table that failed again. They fit in the 30 seconds a response's waitUntil has. */
const RETRY_WAITS_MS: ReadonlyArray<number> = [1000, 4000, 10_000];

type Tell = (table: DurableObjectStub<TableObject>) => Promise<void>;

/** What a failed try is logged with. Never a player's name. */
type FailureLine = {
  readonly log: string;
  readonly table?: string;
  readonly user: string;
};

/** Tells every table a player can have a page open at something about them, without holding up the response. By then the request's own connections have ended, so each look at their visits has a new one. A table that's telling the others leaves itself out. */
export function tellTables(
  userId: string,
  tell: Tell,
  teller: string | null = null,
): void {
  const tellAll = (names: ReadonlyArray<string>) =>
    Promise.all(
      names.flatMap((name) =>
        name === teller
          ? []
          : [
              withRetries(() => tell(exports.TableObject.getByName(name)), {
                log: "tellFailed",
                table: name,
                user: userId,
              }),
            ],
      ),
    );
  waitUntil(
    Promise.all([
      tellAll(PERMANENT_TABLES),
      withRetries(() => withClient((client) => visitedTables(client, userId)), {
        log: "visitsUnread",
        user: userId,
      }).then((names) => tellAll(names ?? [])),
    ]),
  );
}

/** What it answers in the end, or null once every try has failed. Each failure is logged. */
async function withRetries<Result>(
  attempt: () => Promise<Result>,
  line: FailureLine,
): Promise<Result | null> {
  for (const waitMs of RETRY_WAITS_MS) {
    try {
      return await attempt();
    } catch (error) {
      logFailure(line, true, error);
      await new Promise((resolve) => {
        setTimeout(resolve, waitMs);
      });
    }
  }
  try {
    return await attempt();
  } catch (error) {
    logFailure(line, false, error);
    return null;
  }
}

function logFailure(
  line: FailureLine,
  willRetry: boolean,
  error: unknown,
): void {
  const cause = error instanceof Error ? error.stack : String(error);
  console.error(JSON.stringify({ ...line, willRetry, error: cause }));
}
