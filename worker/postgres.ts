import { env } from "cloudflare:workers";
import { Client, types, TypeOverrides } from "pg";

function safeInteger(text: string): number {
  const value = Number(text);
  if (!Number.isSafeInteger(value)) {
    throw new RangeError("A bigint from Postgres is outside the safe integers");
  }
  return value;
}

const TYPES = new TypeOverrides();
TYPES.setTypeParser(types.builtins.INT8, safeInteger);

/** A new client each time, for the caller to connect and end. Hyperdrive does the pooling. */
export function postgresClient(): Client {
  const client = new Client({
    connectionString: env.POSTGRES.connectionString,
    types: TYPES,
  });
  // On Workers, pg emits an error whenever a client ends, and one with no listener is thrown.
  // Nothing is lost: when a connection drops, its queries reject.
  client.on("error", () => {});
  return client;
}
