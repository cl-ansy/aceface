import { SEAT_NUMBERS, SPOTS } from "@aceface/engine/roulette";
import type { RoundSummary } from "@aceface/engine/roulette";
import { runInDurableObject } from "cloudflare:test";
import { expect, test } from "vitest";

import {
  MAX_UNSENT_ROUNDS,
  MAX_WHOLE_ROUNDS,
  newItem,
  withoutDetails,
} from "./outboxItems.ts";
import type { RoundEntry } from "./outboxItems.ts";
import { tableNamed } from "../testing/seats.ts";

/** https://developers.cloudflare.com/durable-objects/platform/limits/ */
const MAX_ROW_BYTES = 8_000_000;
/** One more digit on every spot, and the message that sets the bets is past `MAX_MESSAGE_BYTES`. */
const LONGEST_AMOUNT_CENTS = 10 ** 14;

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
    players: SEAT_NUMBERS.map((seat) => ({
      seat,
      userId: crypto.randomUUID(),
      tableSessionId: crypto.randomUUID(),
      wageredCents: -netCents,
      netCents,
    })),
    outcome: "00",
    hands: [],
    shoe: null,
  };
}

test("a full outbox of the largest rounds fits in the table's row", async () => {
  const outbox = Array.from({ length: MAX_UNSENT_ROUNDS }, (_, index) =>
    newItem(
      index < MAX_UNSENT_ROUNDS - MAX_WHOLE_ROUNDS
        ? withoutDetails(largestRound(index))
        : largestRound(index),
      Date.now(),
    ),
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
          "SELECT length(state) + length(table_sessions) + length(outbox) AS bytes FROM table_record",
        )
        .one().bytes;
    },
  );

  expect(rowBytes).toBeLessThan(MAX_ROW_BYTES);
});
