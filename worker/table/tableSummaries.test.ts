import { viewFor } from "@aceface/engine/blackjack";
import type { Hand, SeatNumber, TableIntent } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";
import { createTableRules, roulette } from "@aceface/engine/roulette";
import type { Bets } from "@aceface/engine/roulette";
import { describe, expect, test } from "vitest";

import { blackjackSummary, rouletteSummary } from "./tableSummaries.ts";

const NOW = 1_800_000_000_000;
const BET_CENTS = 1000;
const BALANCE_CENTS = 100_000;

// Seat 3 gets 11 and seat 5 gets 18, against a 6.
const DOUBLE_SHOE: Hand = ["H5", "S9", "D6", "C6", "D9", "CT", "H9"];
// Seat 3 gets two 8s and seat 5 gets 18, against a 6.
const SPLIT_SHOE: Hand = ["H8", "S9", "D6", "C8", "D9", "CT", "H9", "H7"];

function bet(seat: SeatNumber): TableIntent {
  return { type: "bet", seat, amountCents: BET_CENTS };
}

/** What a lobby shows after seats 3 and 5 sit down and these happen. */
function blackjackAfter(shoeTop: Hand, ...intents: ReadonlyArray<TableIntent>) {
  const state = intents.reduce(
    (before, intent) => applied(before, intent).state,
    seatedTable([3, 5], { shoeTop }),
  );
  return blackjackSummary(viewFor(state, []));
}

/** What a lobby shows once seat 2 has sat down and bet. */
function rouletteWith(bets: Bets) {
  let state = roulette.openTable(createTableRules(), NOW, () => 0);
  for (const intent of [
    { type: "join", seat: 2, balanceCents: BALANCE_CENTS },
    { type: "setBets", seat: 2, bets },
  ] as const) {
    const result = roulette.applyIntent(state, intent, NOW, () => 0);
    if (result.kind === "rejected") {
      throw new Error(`${intent.type} refused: ${result.reason}`);
    }
    state = result.state;
  }
  return rouletteSummary(roulette.viewFor(state, []));
}

describe("a blackjack table", () => {
  test("with nobody seated has no seats to show", () => {
    expect(blackjackSummary(viewFor(seatedTable([]), []))).toEqual({
      phase: "waiting",
      taken: [],
    });
  });

  test("shows a bet as it's placed", () => {
    expect(blackjackAfter([], bet(3))).toEqual({
      phase: "betting",
      taken: [
        { seat: 3, betCents: BET_CENTS },
        { seat: 5, betCents: 0 },
      ],
    });
  });

  test("shows no more than the bets once the cards are out", () => {
    expect(blackjackAfter(DOUBLE_SHOE, bet(3), bet(5))).toEqual({
      phase: "playing",
      taken: [
        { seat: 3, betCents: BET_CENTS },
        { seat: 5, betCents: BET_CENTS },
      ],
    });
  });

  test.each([
    ["doubled", DOUBLE_SHOE, "double"],
    ["split", SPLIT_SHOE, "split"],
  ] as const)("shows all of a %s bet", (_, shoeTop, type) => {
    const { taken } = blackjackAfter(shoeTop, bet(3), bet(5), {
      type,
      seat: 3,
    });

    expect(taken[0]).toEqual({ seat: 3, betCents: 2 * BET_CENTS });
  });

  test("shows no bet for someone who took a seat with another's hand", () => {
    const { taken } = blackjackAfter(
      DOUBLE_SHOE,
      bet(3),
      bet(5),
      { type: "leave", seat: 3 },
      { type: "join", seat: 3, balanceCents: BALANCE_CENTS },
    );

    expect(taken).toEqual([
      { seat: 3, betCents: 0 },
      { seat: 5, betCents: BET_CENTS },
    ]);
  });
});

describe("a roulette table", () => {
  test("shows the sum of a seat's bets", () => {
    expect(rouletteWith({ red: 1000, "0-00": 500 })).toEqual({
      phase: "betting",
      taken: [{ seat: 2, betCents: 1500 }],
    });
  });
});
