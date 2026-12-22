import { env } from "cloudflare:workers";

/** Sets a wallet up for a test, without a table. */
export async function changeBalance(
  userId: string,
  cents: number,
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO ledger
       (user_id, table_id, ref, kind, balance_change_cents, debt_change_cents)
     VALUES (?1, 'test', ?2, 'grant', ?3, 0)`,
  )
    .bind(userId, crypto.randomUUID(), cents)
    .run();
}
