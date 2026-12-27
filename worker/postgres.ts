import { env, waitUntil } from "cloudflare:workers";
import { Client, DatabaseError, Pool, types, TypeOverrides } from "pg";

/** What a statement can be sent on: a client, or a pool, which picks one. */
export type Queryable = Pick<Client, "query">;

// https://www.postgresql.org/docs/current/errcodes-appendix.html
const DEADLOCK_DETECTED = "40P01";

/** A Worker can have six connections open at once, and Turnstile's check is one. */
const MAX_REQUEST_CLIENTS = 5;
/** Under `SIT_ANSWER_MS`, so a sit hears why its buy-in failed, and under `RETRY_MS`, so a table's next try doesn't start with this one still connecting. */
export const CONNECT_TIMEOUT_MS = 2000;
/** Over the second Postgres waits before it breaks a deadlock, and with `CONNECT_TIMEOUT_MS` under `RETRY_MS`, so a table's next try doesn't start with this one still waiting on a Postgres that never answers. That holds because the outbox sends nothing more in a try once a query goes unanswered. Postgres can still carry out what timed out here, so it has to be safe to send again. */
export const QUERY_TIMEOUT_MS = 2500;

function safeInteger(text: string): number {
  const value = Number(text);
  if (!Number.isSafeInteger(value)) {
    throw new RangeError("A bigint from Postgres is outside the safe integers");
  }
  return value;
}

const TYPES = new TypeOverrides();
TYPES.setTypeParser(types.builtins.INT8, safeInteger);

class RequestClient extends Client {
  isEnding = false;

  constructor() {
    super({
      connectionString: env.POSTGRES.connectionString,
      connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
      query_timeout: QUERY_TIMEOUT_MS,
      types: TYPES,
    });
    // On Workers, pg emits an error whenever a client ends, and one with no listener is thrown.
    this.on("error", (error) => {
      if (!this.isEnding) {
        console.error("A Postgres connection dropped", error);
      }
    });
    // It quotes the row that broke a constraint, so a name, an email or a token would be in the log with the error.
    this.connection.on("errorMessage", (error: DatabaseError) => {
      delete error.detail;
    });
  }

  override end(): Promise<void>;
  override end(callback: (error: Error) => void): void;
  override end(callback?: (error: Error) => void): Promise<void> | void {
    this.isEnding = true;
    return callback ? super.end(callback) : super.end();
  }
}

/** A new client each time, for the caller to connect and end. Hyperdrive does the pooling. */
export function postgresClient(): Client {
  return new RequestClient();
}

/**
 * A new pool for one request, for the caller to end. It connects only once it's
 * asked something, and what's asked in turn shares a connection.
 */
export function requestPool(): Pool {
  const pool = new Pool({
    Client: RequestClient,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    max: MAX_REQUEST_CLIENTS,
  });
  // It passes on what its clients emit, which they've logged, and one with no listener is thrown.
  pool.on("error", () => {});
  return pool;
}

/** Runs one piece of work on a client of its own, which ends without holding up the answer. */
export async function withClient<Result>(
  work: (client: Client) => Promise<Result>,
): Promise<Result> {
  const client = postgresClient();
  try {
    await client.connect();
    return await work(client);
  } finally {
    waitUntil(client.end());
  }
}

export function hasCode(error: unknown, code: string): boolean {
  return error instanceof DatabaseError && error.code === code;
}

/**
 * Sends a call once more when Postgres ended it to break a deadlock, which rolls
 * it back whole. Two deletes of the same guesses can each wait for the other.
 * Never for a call in a caller's transaction, which that error has already ended.
 */
export async function againOnDeadlock<Result>(
  send: () => Promise<Result>,
): Promise<Result> {
  try {
    return await send();
  } catch (error) {
    if (!hasCode(error, DEADLOCK_DETECTED)) {
      throw error;
    }
    return send();
  }
}
