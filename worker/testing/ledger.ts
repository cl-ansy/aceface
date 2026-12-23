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

/** Has D1 refuse some of what goes into the ledger, until `acceptAll`. */
export async function refuseLedger(condition: string): Promise<void> {
  await env.DB.exec(
    `CREATE TRIGGER refused BEFORE INSERT ON ledger WHEN ${condition} BEGIN SELECT RAISE(ABORT, 'D1 refused it'); END`,
  );
}

export async function acceptAll(): Promise<void> {
  await env.DB.exec("DROP TRIGGER IF EXISTS refused");
}
