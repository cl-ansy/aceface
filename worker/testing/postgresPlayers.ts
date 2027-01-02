import { MARKER_CENTS } from "@aceface/engine";
import type { Client } from "pg";

import { readWallet, SAVED_BALANCE_CENTS } from "../money.ts";
import type { Queryable } from "../postgres.ts";

/** A guest with no wallet yet. */
export async function insertUser(client: Client): Promise<string> {
  const id = crypto.randomUUID();
  await client.query(
    `INSERT INTO "user" ("id", "name", "email", "emailVerified", "isAnonymous")
     VALUES ($1, 'Guest', $2, false, true)`,
    [id, `${id}@example.com`],
  );
  return id;
}

export async function ban(client: Client, userId: string): Promise<void> {
  await client.query(`UPDATE "user" SET "banned" = true WHERE "id" = $1`, [
    userId,
  ]);
}

/** Gives a player a password's account row, and its id. */
export async function insertAccount(
  client: Client,
  userId: string,
  passwordHash: string | null = null,
): Promise<string> {
  const id = crypto.randomUUID();
  await client.query(
    `INSERT INTO "account"
       ("id", "accountId", "providerId", "userId", "password", "updatedAt")
     VALUES ($1, $2, 'credential', $3, $4, now())`,
    [id, userId, userId, passwordHash],
  );
  return id;
}

/** What `finish_link` gives a player it saves, sent alone. It does nothing without the account's row. */
export async function savedGrants(
  client: Client,
  userId: string,
  accountId: string,
): Promise<void> {
  await client.query("SELECT saved_grants($1, $2, $3)", [
    userId,
    accountId,
    SAVED_BALANCE_CENTS,
  ]);
}

/** A saved player with a password, and no wallet yet. */
export async function savedPlayer(
  client: Client,
  passwordHash: string,
): Promise<{ readonly userId: string; readonly email: string }> {
  const userId = await insertUser(client);
  const email = `saved-${userId}@example.com`;
  await client.query(
    `UPDATE "user"
     SET "email" = $2, "emailVerified" = true, "isAnonymous" = false
     WHERE "id" = $1`,
    [userId, email],
  );
  await insertAccount(client, userId, passwordHash);
  return { userId, email };
}

export async function insertSession(
  client: Client,
  userId: string,
): Promise<{ readonly id: string; readonly token: string }> {
  const session = { id: crypto.randomUUID(), token: crypto.randomUUID() };
  await client.query(
    `INSERT INTO "session" ("id", "token", "userId", "expiresAt", "updatedAt")
     VALUES ($1, $2, $3, now() + interval '1 hour', now())`,
    [session.id, session.token, userId],
  );
  return session;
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

/** Adds a marker's debt, and none of its credits, at a table the player leaves with nothing. */
export async function owe(client: Queryable, userId: string): Promise<void> {
  await client.query(
    `INSERT INTO ledger
       (user_id, table_code, ref, kind, balance_change_cents, debt_change_cents,
        table_session_id)
     VALUES ($1, 'test', $2, 'buyIn', 0, 0, NULL),
       ($1, 'wallet', $3, 'marker', 0, $4, $2::uuid),
       ($1, 'test', $2, 'cashOut', 0, 0, NULL)`,
    [userId, crypto.randomUUID(), crypto.randomUUID(), MARKER_CENTS],
  );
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
