import { describe, expect, it } from "vitest";

import type { SeatedAction } from "./intents.ts";
import { reduce } from "./reducer.ts";
import { DEFAULT_TABLE_RULES, SEAT_NUMBERS } from "./rules.ts";
import type { SeatNumber } from "./rules.ts";
import type { Hand, TableState } from "./state.ts";
import { applied, seatedTable, START_BALANCE_CENTS } from "./testing/tables.ts";

const BET_START = 1_000_000;
const BET_CENTS = 1000;
const EARLY_MS = 1;

// Seats 1 and 2 hold 19 and 17, with the dealer's up card third.
const LOW_UP: Hand = ["ST", "S8", "D7", "S9", "C9", "H9"];
const TEN_UP: Hand = ["ST", "S8", "DT", "S9", "C9", "H9"];
const ACE_UP: Hand = ["ST", "S8", "DA", "S9", "C9", "H9"];
// Seat 1 holds a pair of eights, then a blackjack.
const PAIR: Hand = ["H8", "S8", "D7", "C8", "C9", "H9"];
const NATURAL_V_ACE: Hand = ["ST", "S8", "DA", "SA", "C9", "H9"];

function dealt(
  shoeTop: Hand,
  {
    seats = [1, 2],
    betCents = BET_CENTS,
  }: { seats?: ReadonlyArray<SeatNumber>; betCents?: number } = {},
): TableState {
  return seats.reduce(
    (state, seat) =>
      applied(state, { type: "bet", seat, amountCents: betCents }, BET_START)
        .state,
    seatedTable(seats, { shoeTop }),
  );
}

function opensAt(state: TableState): number {
  const time = state.round?.opensAt;
  if (typeof time !== "number") {
    throw new Error("The round has opened no window");
  }
  return time;
}

describe.each<[SeatedAction, Hand]>([
  [{ type: "hit", seat: 1 }, LOW_UP],
  [{ type: "stand", seat: 1 }, LOW_UP],
  [{ type: "double", seat: 1 }, LOW_UP],
  [{ type: "surrender", seat: 1 }, LOW_UP],
  [{ type: "split", seat: 1 }, PAIR],
  [{ type: "insurance", seat: 1, take: true }, ACE_UP],
  [{ type: "evenMoney", seat: 1, take: true }, NATURAL_V_ACE],
])("$type", (action, shoeTop) => {
  it("is refused before the deal has landed", () => {
    const state = dealt(shoeTop);

    const result = reduce(state, action, opensAt(state) - EARLY_MS);

    expect(result).toEqual({ kind: "rejected", reason: "wrongPhase" });
  });

  it("is taken once the deal has landed", () => {
    const state = dealt(shoeTop);

    const result = reduce(state, action, opensAt(state));

    expect(result.kind).toBe("applied");
  });
});

describe("a turn after the deal", () => {
  it("gets its whole timeout from when the deal has landed", () => {
    const state = dealt(LOW_UP);

    expect(state.nextDeadline?.at).toBe(
      opensAt(state) + DEFAULT_TABLE_RULES.turnTimeoutMs,
    );
  });

  it("waits longer the more cards were dealt", () => {
    const full = dealt([], { seats: SEAT_NUMBERS });

    expect(opensAt(full)).toBeGreaterThan(opensAt(dealt(LOW_UP)));
  });

  it("waits for the last round's cards to clear", () => {
    const settled: TableState = {
      ...seatedTable([1], { shoeTop: ["ST", "D7", "S9", "H9"] }),
      lastRound: {
        dealer: ["S9", "C8"],
        hands: [],
        insurance: [],
        departedSeats: [],
      },
    };
    const first = dealt(["ST", "D7", "S9", "H9"], { seats: [1] });

    const second = applied(
      settled,
      { type: "bet", seat: 1, amountCents: BET_CENTS },
      BET_START,
    ).state;

    expect(opensAt(second)).toBeGreaterThan(opensAt(first));
  });

  it("waits for the peek under a ten", () => {
    expect(opensAt(dealt(TEN_UP))).toBeGreaterThan(opensAt(dealt(LOW_UP)));
  });

  it("waits for the peek under an ace nobody can insure against", () => {
    const allIn = dealt(ACE_UP, { betCents: START_BALANCE_CENTS });

    expect(opensAt(allIn)).toBe(opensAt(dealt(TEN_UP)));
  });

  it("still waits when the player before it leaves during the deal", () => {
    const state = dealt(LOW_UP);

    const left = applied(state, { type: "leave", seat: 1 }, BET_START).state;

    expect(left.nextDeadline?.at).toBe(
      opensAt(state) + DEFAULT_TABLE_RULES.turnTimeoutMs,
    );
  });
});

describe("the insurance window after the deal", () => {
  it("gets its whole length from when the deal has landed", () => {
    const state = dealt(ACE_UP);

    expect(state.nextDeadline?.at).toBe(
      opensAt(state) + DEFAULT_TABLE_RULES.insuranceWindowMs,
    );
  });
});
