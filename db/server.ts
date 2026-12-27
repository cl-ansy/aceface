import { Client } from "pg";
import type { ClientBase } from "pg";

import { databaseUrl, LOCAL_ADMIN_URL, OWNER, WORKER } from "./local.ts";

/** The server's admin. Set POSTGRES_ADMIN_URL to use a server `pnpm db:up` didn't start. */
export const ADMIN_URL = process.env.POSTGRES_ADMIN_URL ?? LOCAL_ADMIN_URL;

export function ownerUrl(database: string): string {
  return databaseUrl(ADMIN_URL, OWNER, database);
}

export function workerUrl(database: string): string {
  return databaseUrl(ADMIN_URL, WORKER, database);
}

export function adminUrl(database: string): string {
  const url = new URL(ADMIN_URL);
  url.pathname = database;
  return url.href;
}

export async function withClient<Result>(
  url: string,
  run: (client: ClientBase) => Promise<Result>,
): Promise<Result> {
  const client = new Client(url);
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}
