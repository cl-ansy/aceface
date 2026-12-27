import { escapeIdentifier } from "pg";
import type { Client } from "pg";
import { expect, vi } from "vitest";

import { postgresClient } from "../postgres.ts";

type Request<Result> = (own: Client) => Promise<Result>;

let clients: Array<Client> = [];

/** A connected client, which `endClients` ends. */
export async function connect(): Promise<Client> {
  const opened = postgresClient();
  clients.push(opened);
  await opened.connect();
  return opened;
}

export async function endClients(): Promise<void> {
  await Promise.all(clients.map((open) => open.end()));
  clients = [];
}

/** Runs requests at once, each on a connection of its own. */
export function atOnce<Result>(
  requests: ReadonlyArray<Request<Result>>,
): Promise<ReadonlyArray<Result>> {
  return Promise.all(requests.map(async (send) => send(await connect())));
}

/**
 * Holds a lock until every request waits for it or for one ahead of it, in the
 * order given. A later one that didn't have to wait has its answer while the
 * first is still held up, so a missing lock shows in the answers. Each has to
 * get its answer from one call, since one that's sent again after an error can
 * come out right without the lock.
 */
export async function race<Result>(
  hold: (holder: Client) => Promise<void>,
  requests: ReadonlyArray<Request<Result>>,
): Promise<ReadonlyArray<Result>> {
  const holder = await connect();
  const racers = await Promise.all(
    requests.map(async (send) => {
      const own = await connect();
      const pid = await backendPid(own);
      return { own, send, pid, query: vi.spyOn(own, "query") };
    }),
  );
  await holder.query("BEGIN");
  await hold(holder);

  const answers: Array<Promise<Result>> = [];
  for (const { own, send, pid } of racers) {
    const answer = send(own);
    const isBlocked = waitUntilBlocked(holder, pid);
    await (answers.length === 0
      ? isBlocked
      : Promise.race([isBlocked, answer]));
    answers.push(answer);
  }
  await holder.query("COMMIT");

  const results = await Promise.all(answers);
  for (const { query } of racers) {
    expect(query).toHaveBeenCalledOnce();
  }
  return results;
}

/** Locks a player's wallet until the holder's transaction ends. */
export function holdWallet(userId: string) {
  return async (holder: Client): Promise<void> => {
    await holder.query("SELECT lock_wallets(ARRAY[$1]::uuid[])", [userId]);
  };
}

/** Lets a table be read but not written until the holder's transaction ends. */
export function holdWrites(table: string) {
  return async (holder: Client): Promise<void> => {
    await holder.query(
      `LOCK TABLE ${escapeIdentifier(table)} IN EXCLUSIVE MODE`,
    );
  };
}

async function backendPid(of: Client): Promise<number | undefined> {
  const { rows } = await of.query<{ pid: number }>(
    "SELECT pg_backend_pid() AS pid",
  );
  return rows[0]?.pid;
}

async function waitUntilBlocked(
  observer: Client,
  pid: number | undefined,
): Promise<void> {
  await vi.waitFor(async () => {
    const { rows } = await observer.query(
      "SELECT cardinality(pg_blocking_pids($1)) > 0 AS is_blocked",
      [pid],
    );
    expect(rows).toEqual([{ is_blocked: true }]);
  });
}
