// Stands in for `cloudflare:workers` in the db project, which runs in Node. It has only what `postgres.ts` and the tests' helpers use.
import { inject } from "vitest";

import { copyTemplate } from "../../db/testDatabases.ts";

// Each test file loads this again, so each gets a database of its own.
const connectionString = await copyTemplate(inject("postgresTemplate"));

export const env = {
  POSTGRES: {
    // A getter, as Hyperdrive's is, since tests spy on it.
    get connectionString() {
      return connectionString;
    },
  },
};

/** Node goes on with the promise by itself. */
export function waitUntil(_promise: Promise<unknown>): void {}
