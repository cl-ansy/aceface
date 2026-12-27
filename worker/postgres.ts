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

class RequestClient extends Client {
  isEnding = false;

  override end(): Promise<void>;
  override end(callback: (error: Error) => void): void;
  override end(callback?: (error: Error) => void): Promise<void> | void {
    this.isEnding = true;
    return callback ? super.end(callback) : super.end();
  }
}

/** A new client each time, for the caller to connect and end. Hyperdrive does the pooling. */
export function postgresClient(): Client {
  const client = new RequestClient({
    connectionString: env.POSTGRES.connectionString,
    types: TYPES,
  });
  // On Workers, pg emits an error whenever a client ends, and one with no listener is thrown.
  client.on("error", (error) => {
    if (!client.isEnding) {
      console.error("A Postgres connection dropped", error);
    }
  });
  return client;
}
