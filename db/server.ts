import { Client } from "pg";
import type { ClientBase } from "pg";

import { databaseUrl, LOCAL_ADMIN_URL, OWNER, WORKER } from "./local.ts";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

/** Gives the URL back, or throws when its server isn't on this machine. */
export function loopbackUrl(url: string): string {
  // The host pg would connect to, since a URL's query can name another one.
  if (!LOOPBACK_HOSTS.has(new Client(url).host)) {
    throw new Error(
      "POSTGRES_ADMIN_URL has to be a server on this machine. Its logins get the passwords in db/local.ts, which are public, and its test databases are dropped.",
    );
  }
  return url;
}

/** The server's admin. Set POSTGRES_ADMIN_URL to use a server `pnpm db:up` didn't start. */
export const ADMIN_URL = loopbackUrl(
  process.env.POSTGRES_ADMIN_URL ?? LOCAL_ADMIN_URL,
);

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
