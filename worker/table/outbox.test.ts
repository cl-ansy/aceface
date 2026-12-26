import { env } from "cloudflare:workers";
import { expect, test } from "vitest";

import { sendEntries } from "./outbox.ts";

function gameOf(roundId: string): Promise<string | null> {
  return env.DB.prepare("SELECT game FROM rounds WHERE id = ?1")
    .bind(roundId)
    .first<string>("game");
}

test("a round is recorded with its table's game", async () => {
  await sendEntries(env.DB, "roulette", [
    {
      kind: "round",
      ref: "roulette-round",
      tableId: "roulette",
      endedAtSeconds: 0,
      summary: {},
      players: [],
    },
  ]);

  expect(await gameOf("roulette-round")).toBe("roulette");
});

test("a round from a Worker that knows no games is blackjack", async () => {
  await env.DB.prepare(
    `INSERT INTO rounds (id, table_id, summary, ended_at)
     VALUES ('old-round', 'main', '{}', 0)`,
  ).run();

  expect(await gameOf("old-round")).toBe("blackjack");
});
