import { env } from "cloudflare:workers";
import { Client, Connection } from "pg";
import type { QueryResult } from "pg";
import { vi } from "vitest";

import { QUERY_TIMEOUT_MS } from "../postgres.ts";

declare module "pg" {
  interface Connection {
    /** pg's own, which its types leave out. */
    sync(): void;
  }
}

type Send = () => Promise<QueryResult>;
type Interceptor = {
  readonly sql: RegExp;
  readonly intercept: (send: Send) => Promise<QueryResult>;
};
type Callback = (error: unknown, result?: QueryResult) => void;

/** Nothing listens on this port. */
const CLOSED_HOST = "127.0.0.1:1";

type ClientQuery = {
  readonly call: (
    client: Client,
    ...args: ReadonlyArray<unknown>
  ) => Promise<QueryResult>;
};

// The one below the spy, since a spy's own implementation would call itself.
// oxlint-disable-next-line typescript/unbound-method -- only ever called on a client
const query: ClientQuery = Client.prototype.query;
let interceptors: Array<Interceptor> = [];

/**
 * Puts something in the way of the next query whose SQL matches, on any
 * connection. It's handed the query to send, or not. It runs in the request it
 * holds up, so it can't use a client the test connected. `vi.restoreAllMocks`
 * ends it.
 */
export function interceptQuery(
  sql: RegExp,
  intercept: Interceptor["intercept"],
): void {
  // oxlint-disable-next-line typescript/unbound-method -- only looked at
  if (!vi.isMockFunction(Client.prototype.query)) {
    interceptors = [];
    // oxlint-disable-next-line typescript/no-misused-promises -- typed as the overload with a callback, and it's all of them
    vi.spyOn(Client.prototype, "query").mockImplementation(answerQuery);
  }
  interceptors.push({ sql, intercept });
}

function answerQuery(
  this: Client,
  ...args: ReadonlyArray<unknown>
): Promise<QueryResult> | undefined {
  const text = String(args[0]);
  const found = interceptors.find(({ sql }) => sql.test(text));
  if (found === undefined) {
    return query.call(this, ...args);
  }
  interceptors = interceptors.filter((other) => other !== found);
  const callback = args.find(isCallback);
  const answer = found.intercept(() =>
    query.call(this, ...args.filter((arg) => !isCallback(arg))),
  );
  if (callback === undefined) {
    return answer;
  }
  // As a pool sends it.
  answer.then((result) => {
    callback(undefined, result);
  }, callback);
  return undefined;
}

function isCallback(value: unknown): value is Callback {
  return typeof value === "function";
}

/** Has the next query whose SQL matches fail, as when a connection drops. */
export function failNextQuery(sql: RegExp): void {
  interceptQuery(sql, () => Promise.reject(new Error("Postgres is down")));
}

/**
 * Has the next query whose SQL matches never get an answer, on a connection that
 * stays open, and time out at once. Every other query keeps its real timeout,
 * which moving a fake clock would run out too. It needs values, since only those
 * wait for a sync.
 */
export function hangNextQuery(sql: RegExp): void {
  interceptQuery(sql, (send) => {
    const setTimer = globalThis.setTimeout;
    const timers = vi
      .spyOn(globalThis, "setTimeout")
      .mockImplementation((run, ms) =>
        setTimer(run, ms === QUERY_TIMEOUT_MS ? 0 : ms),
      );
    // Postgres holds its answer, and the write, until it's sent this.
    vi.spyOn(Connection.prototype, "sync").mockReturnValueOnce(undefined);
    const answer = send();
    timers.mockRestore();
    return answer;
  });
}

/** Watches what's sent to Postgres from here on. `vi.restoreAllMocks` ends it. */
export function watchQueries(): {
  /** The SQL so far, in order. */
  readonly sent: () => ReadonlyArray<string>;
  /** How many different clients sent a query whose SQL matches. */
  readonly clientsOf: (sql: RegExp) => number;
  /** How many were sent before another spy's first call. */
  readonly countBefore: (spy: {
    readonly mock: { readonly invocationCallOrder: ReadonlyArray<number> };
  }) => number;
} {
  const { mock: queries } = vi.spyOn(Client.prototype, "query");
  return {
    sent: () => queries.calls.map(([text]) => String(text)),
    clientsOf: (sql) =>
      new Set(
        queries.contexts.filter((_, call) =>
          sql.test(String(queries.calls[call]?.[0])),
        ),
      ).size,
    countBefore({ mock }) {
      const [first] = mock.invocationCallOrder;
      if (first === undefined) {
        throw new Error("The other spy was never called");
      }
      return queries.invocationCallOrder.filter((order) => order < first)
        .length;
    },
  };
}

/** Has nothing answer where Postgres was, for every new connection, until it's called back. */
export function stopPostgres(): { readonly start: () => void } {
  const url = new URL(env.POSTGRES.connectionString);
  url.host = CLOSED_HOST;
  const address = vi
    .spyOn(env.POSTGRES, "connectionString", "get")
    .mockReturnValue(url.href);
  return {
    start: () => {
      address.mockRestore();
    },
  };
}
