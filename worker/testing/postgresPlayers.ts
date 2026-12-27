import type { Client } from "pg";

import { readWallet } from "../money.ts";

/** A player with no wallet yet. */
export async function insertUser(client: Client): Promise<string> {
  const id = crypto.randomUUID();
  await client.query(
    `INSERT INTO "user" ("id", "name", "email", "emailVerified")
     VALUES ($1, 'Guest', $2, false)`,
    [id, `${id}@example.com`],
  );
  return id;
}

/** Gives a player a password's account row, and its id. */
export async function insertAccount(
  client: Client,
  userId: string,
): Promise<string> {
  const id = crypto.randomUUID();
  await client.query(
    `INSERT INTO "account" ("id", "accountId", "providerId", "userId", "updatedAt")
     VALUES ($1, $2, 'credential', $3, now())`,
    [id, userId, userId],
  );
  return id;
}

/** A player whose wallet opened with these cents in place of the starting grant. */
export async function playerWith(
  client: Client,
  balanceCents: number,
): Promise<string> {
  const userId = await insertUser(client);
  await client.query(
    `INSERT INTO ledger
       (user_id, table_code, ref, kind, balance_change_cents, debt_change_cents)
     VALUES ($1, 'wallet', 'signup', 'grant', $2, 0)`,
    [userId, balanceCents],
  );
  return userId;
}

/** Grants what a wallet is short of these cents, or loses what it has over them at a table of its own. */
export async function setBalance(
  client: Client,
  userId: string,
  balanceCents: number,
): Promise<void> {
  const wallet = await readWallet(client, userId);
  if (wallet === null) {
    throw new Error("The player has no wallet");
  }
  const changeCents = balanceCents - wallet.balanceCents;
  const ref = crypto.randomUUID();
  if (changeCents >= 0) {
    await client.query(
      `INSERT INTO ledger
         (user_id, table_code, ref, kind, balance_change_cents, debt_change_cents)
       VALUES ($1, 'wallet', $2, 'grant', $3, 0)`,
      [userId, ref, changeCents],
    );
    return;
  }
  await client.query(
    `INSERT INTO ledger
       (user_id, table_code, ref, kind, balance_change_cents, debt_change_cents)
     VALUES ($1, 'test', $2, 'buyIn', $3, 0), ($1, 'test', $2, 'cashOut', 0, 0)`,
    [userId, ref, changeCents],
  );
}
