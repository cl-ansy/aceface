import { CODE_PREFIXES } from "../../apiContract.ts";
import type { GameName } from "../../apiContract.ts";
import { randomCode } from "../lobby/lobbyCodes.ts";
import { withClient } from "../postgres.ts";

/** Adds a table with a code, as players made them before lobbies, and gives its code. The Worker makes no more, and still plays the ones there are. */
export async function addCodedTable(
  creatorId: string,
  {
    name = null,
    game = "blackjack",
    createdAt = new Date(),
  }: {
    readonly name?: string | null;
    readonly game?: GameName;
    readonly createdAt?: Date;
  } = {},
): Promise<string> {
  const code = CODE_PREFIXES[game] + randomCode();
  await withClient((client) =>
    client.query(
      `INSERT INTO live_tables
         (code, creator_id, ip, idempotency_key, name, created_at)
       VALUES ($1, $2, '192.0.2.1', $3, $4, $5)`,
      [code, creatorId, crypto.randomUUID(), name, createdAt],
    ),
  );
  return code;
}
