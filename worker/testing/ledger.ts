import { env } from "cloudflare:workers";
import { Client, escapeIdentifier } from "pg";

import { OWNER } from "../../db/local.ts";
import { readWallet } from "../money.ts";
import { withClient } from "../postgres.ts";
import { setBalance } from "./postgresPlayers.ts";

/** Adds to a wallet for a test, or takes from it, without a table. */
export async function changeBalance(
  userId: string,
  cents: number,
): Promise<void> {
  await withClient(async (client) => {
    const wallet = await readWallet(client, userId);
    if (wallet === null) {
      throw new Error("The player has no wallet");
    }
    await setBalance(client, userId, wallet.balanceCents + cents);
  });
}

/** Has Postgres refuse some of what goes into the ledger, until `acceptAll`. The error isn't one that's for good. */
export function refuseLedger(condition: string): Promise<void> {
  return refuseInserts("ledger", condition);
}

/** The same for every round. */
export function refuseRounds(): Promise<void> {
  return refuseInserts("rounds", "TRUE");
}

export async function acceptAll(): Promise<void> {
  await asOwner("DROP FUNCTION IF EXISTS refuse_insert CASCADE");
}

async function refuseInserts(table: string, condition: string): Promise<void> {
  // First by its name, since triggers run in that order.
  await asOwner(`
    CREATE OR REPLACE FUNCTION refuse_insert() RETURNS trigger LANGUAGE plpgsql
    AS $$ BEGIN RAISE EXCEPTION 'Postgres refused it'; END; $$;
    CREATE TRIGGER a_refusal BEFORE INSERT ON ${escapeIdentifier(table)}
    FOR EACH ROW WHEN (${condition}) EXECUTE FUNCTION refuse_insert();`);
}

/** The Worker's own login can't change the schema. */
export async function asOwner(sql: string): Promise<void> {
  const url = new URL(env.POSTGRES.connectionString);
  url.username = OWNER.user;
  url.password = OWNER.password;
  const owner = new Client(url.href);
  // On Workers, pg emits an error whenever a client ends.
  owner.on("error", () => {});
  await owner.connect();
  try {
    await owner.query(sql);
  } finally {
    await owner.end();
  }
}
