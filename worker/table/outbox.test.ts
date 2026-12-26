import { SEAT_NUMBERS, SPOTS } from "@aceface/engine/roulette";
import type { RoundSummary } from "@aceface/engine/roulette";
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, test } from "vitest";

import { MAX_UNSENT_ROUNDS, newItem, sendEntries } from "./outbox.ts";
import type { RoundEntry } from "./outbox.ts";
import { tableNamed } from "../testing/seats.ts";

/** https://developers.cloudflare.com/durable-objects/platform/limits/ */
const MAX_ROW_BYTES = 8_000_000;
/** One more digit on every spot, and the message that sets the bets is past `MAX_MESSAGE_BYTES`. */
const LONGEST_AMOUNT_CENTS = 10 ** 14;
/** As long as Better Auth's. */
const USER_ID = "u".repeat(32);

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

/** Every seat with a bet on every spot. */
function largestRound(index: number): RoundEntry {
  const bets = Object.fromEntries(
    SPOTS.map(({ id }) => [id, LONGEST_AMOUNT_CENTS]),
  );
  const netCents = -LONGEST_AMOUNT_CENTS * SPOTS.length;
  const summary: RoundSummary = {
    pocket: "00",
    seats: SEAT_NUMBERS.map((seat) => ({ seat, bets, netCents })),
  };
  return {
    kind: "round",
    ref: `${crypto.randomUUID()}:${1_000_000 + index}`,
    tableId: "R234567",
    endedAtSeconds: 1_798_286_400,
    summary,
    players: SEAT_NUMBERS.map((seat) => ({ seat, userId: USER_ID, netCents })),
  };
}

test("a full outbox of the largest rounds fits in the table's row", async () => {
  const outbox = Array.from({ length: MAX_UNSENT_ROUNDS }, (_, index) =>
    newItem(largestRound(index), Date.now()),
  );

  const rowBytes = await runInDurableObject(
    tableNamed("roulette"),
    (_, { storage }) => {
      storage.sql.exec(
        "UPDATE table_record SET outbox = ?",
        JSON.stringify(outbox),
      );
      return storage.sql
        .exec<{ bytes: number }>(
          "SELECT length(state) + length(sittings) + length(outbox) AS bytes FROM table_record",
        )
        .one().bytes;
    },
  );

  expect(rowBytes).toBeLessThan(MAX_ROW_BYTES);
});
