import { describe, expect, it } from "vitest";

import type { TableEvent } from "./events.ts";
import { roundResult } from "./host.ts";
import type { TableIntent } from "./intents.ts";
import { SEAT_NUMBERS } from "./rules.ts";
import type { SeatNumber, TableRules } from "./rules.ts";
import type { Hand, TableState } from "./state.ts";
import { runScenario } from "./testing/scenarioRunner.ts";
import { loadScenarios } from "./testing/scenarios.ts";
import { applied, seatedTable } from "./testing/tables.ts";

const BET_CENTS = 1000;
const RICH_CENTS = 100_000;
const DECK_SIZE = 52;

type Step = TableIntent | "timeout";

const stand = (seat: SeatNumber): Step => ({ type: "stand", seat });
const leave = (seat: SeatNumber): Step => ({ type: "leave", seat });
const join = (seat: SeatNumber): Step => ({
  type: "join",
  seat,
  balanceCents: RICH_CENTS,
});

function toIntent(state: TableState, step: Step): TableIntent {
  return step === "timeout"
    ? { type: "timerExpired", deadlineId: state.nextDeadline?.id ?? -1 }
    : step;
}

type Played = {
  readonly state: TableState;
  readonly events: ReadonlyArray<TableEvent>;
};

function played(start: TableState, steps: ReadonlyArray<Step>): Played {
  let state = start;
  const events: Array<TableEvent> = [];
  for (const step of steps) {
    const result = applied(
      state,
      toIntent(state, step),
      step === "timeout" ? state.nextDeadline?.at : undefined,
    );
    state = result.state;
    events.push(...result.events);
  }
  return { state, events };
}

/** These seats bet, which deals from `shoeTop`. */
function dealt(
  shoeTop: Hand,
  {
    seats = [1],
    rules = {},
    balanceCents = RICH_CENTS,
  }: {
    readonly seats?: ReadonlyArray<SeatNumber>;
    readonly rules?: Partial<TableRules>;
    readonly balanceCents?: number;
  } = {},
): TableState {
  return withBets(seatedTable(seats, { shoeTop, rules, balanceCents }), seats);
}

function withBets(
  table: TableState,
  seats: ReadonlyArray<SeatNumber>,
): TableState {
  return played(
    table,
    seats.map((seat) => ({ type: "bet", seat, amountCents: BET_CENTS })),
  ).state;
}

function endOf({ events }: Played) {
  const result = events
    .map(roundResult)
    .find((candidate) => candidate !== null);
  if (!result) {
    throw new Error("The round didn't end");
  }
  return result;
}

/** Each hand's moves and basic strategy's, once these steps end the round. */
function movesAfter(
  start: TableState,
  steps: ReadonlyArray<Step>,
): ReadonlyArray<readonly [moves: string, basicMoves: string]> {
  return endOf(played(start, steps)).hands.map(
    ({ moves, basicMoves }) => [moves, basicMoves] as const,
  );
}

// Seat 1's first card, the dealer's upcard, seat 1's second, the hole card.
const ELEVEN: Hand = ["S5", "H7", "S6", "D9"];
const SIXTEEN_AGAINST_TEN: Hand = ["S9", "HT", "S7", "D9"];
const SIXTEEN_AGAINST_ACE: Hand = ["S9", "HA", "D7", "D9"];
const NATURAL_AGAINST_ACE: Hand = ["SA", "HA", "SK", "D9"];
const EIGHTS: Hand = ["S8", "H7", "D8", "D9"];
const ACES: Hand = ["SA", "C9", "DA", "C8"];

describe("a hand's moves", () => {
  it("have H for a hit", () => {
    const moves = movesAfter(dealt([...ELEVEN, "C2"]), [
      { type: "hit", seat: 1 },
      stand(1),
    ]);

    expect(moves).toEqual([["HS", "DH"]]);
  });

  it("have S for a stand", () => {
    expect(movesAfter(dealt(SIXTEEN_AGAINST_TEN), [stand(1)])).toEqual([
      ["S", "R"],
    ]);
  });

  it("have D for a double", () => {
    expect(
      movesAfter(dealt([...ELEVEN, "C9"]), [{ type: "double", seat: 1 }]),
    ).toEqual([["D", "D"]]);
  });

  it("have R for a surrender", () => {
    expect(
      movesAfter(dealt(SIXTEEN_AGAINST_TEN), [{ type: "surrender", seat: 1 }]),
    ).toEqual([["R", "R"]]);
  });

  it("have P on a split's first hand, and each hand's own moves", () => {
    // Eight-3 doubles onto a 9, and the other eight gets a ten.
    const moves = movesAfter(dealt([...EIGHTS, "C3", "C9", "ST"]), [
      { type: "split", seat: 1 },
      { type: "double", seat: 1 },
      stand(1),
    ]);

    expect(moves).toEqual([
      ["PD", "PD"],
      ["S", "S"],
    ]);
  });

  it.each([
    { name: "I for insurance taken", take: true, moves: "IS" },
    { name: "N for insurance declined", take: false, moves: "NS" },
  ])("start with $name", ({ take, moves }) => {
    expect(
      movesAfter(dealt(SIXTEEN_AGAINST_ACE), [
        { type: "insurance", seat: 1, take },
        stand(1),
      ]),
    ).toEqual([[moves, "NR"]]);
  });

  it.each([
    { name: "E for even money taken", take: true, moves: "E" },
    { name: "N for even money declined", take: false, moves: "N" },
  ])("are $name", ({ take, moves }) => {
    expect(
      movesAfter(dealt(NATURAL_AGAINST_ACE), [
        { type: "evenMoney", seat: 1, take },
      ]),
    ).toEqual([[moves, "N"]]);
  });

  it("have S for a turn that timed out", () => {
    expect(movesAfter(dealt(SIXTEEN_AGAINST_TEN), ["timeout"])).toEqual([
      ["S", "R"],
    ]);
  });

  it("have N for an offer that timed out", () => {
    expect(movesAfter(dealt(NATURAL_AGAINST_ACE), ["timeout"])).toEqual([
      ["N", "N"],
    ]);
  });
});

describe("basic strategy's move", () => {
  it("is for the balance before the move took its bet", () => {
    const table = dealt([...ELEVEN, "C9"], { balanceCents: 2 * BET_CENTS });

    expect(movesAfter(table, [{ type: "double", seat: 1 }])).toEqual([
      ["D", "D"],
    ]);
  });

  it("is one the balance covers", () => {
    const table = dealt([...ELEVEN, "C9"], { balanceCents: BET_CENTS });

    expect(movesAfter(table, [stand(1)])).toEqual([["S", "H"]]);
  });
});

describe("a hand with nothing to decide", () => {
  it("gets no letter for standing at 21", () => {
    expect(
      movesAfter(dealt([...ELEVEN, "CT"]), [{ type: "hit", seat: 1 }]),
    ).toEqual([["H", "D"]]);
  });

  it("gets no letter for standing once doubled", () => {
    expect(
      movesAfter(dealt([...ELEVEN, "C2"]), [{ type: "double", seat: 1 }]),
    ).toEqual([["D", "D"]]);
  });

  it("gets no letter as split aces that can't be played", () => {
    expect(
      movesAfter(dealt([...ACES, "C5", "C6"]), [{ type: "split", seat: 1 }]),
    ).toEqual([
      ["P", "P"],
      ["", ""],
    ]);
  });
});

describe("a player who leaves", () => {
  // Seat 1 has 19, and seat 2 has 11 against a dealer 7.
  const TWO_SEATS: Hand = ["ST", "S5", "H7", "S9", "S6", "D9"];
  const twoSeats = (balanceCents: number) =>
    dealt(TWO_SEATS, { seats: [1, 2], balanceCents });

  it("during an offer gets N for it, then S for their hand", () => {
    expect(movesAfter(dealt(SIXTEEN_AGAINST_ACE), [leave(1)])).toEqual([
      ["NS", "NR"],
    ]);
  });

  it("on their turn gets one S", () => {
    expect(movesAfter(dealt(SIXTEEN_AGAINST_TEN), [leave(1)])).toEqual([
      ["S", "R"],
    ]);
  });

  it("before their turn gets S when it comes", () => {
    const moves = movesAfter(twoSeats(RICH_CENTS), [leave(2), stand(1)]);

    expect(moves[1]).toEqual(["S", "D"]);
  });

  it("is judged by their own balance, not that of the player now in their seat", () => {
    const moves = movesAfter(twoSeats(BET_CENTS), [
      leave(2),
      join(2),
      stand(1),
    ]);

    expect(moves[1]).toEqual(["S", "H"]);
  });

  it("is judged by their own balance once the next player leaves too", () => {
    const moves = movesAfter(twoSeats(BET_CENTS), [
      leave(2),
      join(2),
      leave(2),
      stand(1),
    ]);

    expect(moves[1]).toEqual(["S", "H"]);
  });

  it("gets no letter for a split hand that draws to 21", () => {
    // Seat 1 leaves on ten-5, and the other ten gets an ace.
    const table = dealt(["ST", "H7", "DT", "D9", "C5", "CA"]);

    expect(movesAfter(table, [{ type: "split", seat: 1 }, leave(1)])).toEqual([
      ["PS", "SH"],
      ["", ""],
    ]);
  });

  describe("on split aces", () => {
    const rules = { deckCount: 1, resplitAces: true } as const;

    it("gets S for a pair their balance could split again", () => {
      // Both aces draw another.
      const table = dealt([...ACES, "HA", "CA"], { rules });

      const moves = movesAfter(table, [{ type: "split", seat: 1 }, leave(1)]);

      expect(moves).toEqual([
        ["PS", "PP"],
        ["S", "P"],
      ]);
    });

    it("gets no letter for aces that drew something else", () => {
      const table = dealt([...ACES, "HA", "C5"], { rules });

      const moves = movesAfter(table, [{ type: "split", seat: 1 }, leave(1)]);

      expect(moves[1]).toEqual(["", ""]);
    });
  });
});

/** A one-deck table that has played three rounds, the last of which ran the shoe out. */
function shoeRunsOut(): Played {
  const scenarioCase = loadScenarios().find(
    ({ id }) => id === "one-deck-shoe-runs-out",
  )?.cases[0];
  if (!scenarioCase) {
    throw new Error("Missing scenario one-deck-shoe-runs-out");
  }
  const steps: Array<Played> = [];
  runScenario(scenarioCase, (step) => steps.push(step));
  const last = steps.at(-1);
  if (!last) {
    throw new Error("The scenario has no steps");
  }
  return { state: last.state, events: steps.flatMap(({ events }) => events) };
}

describe("the shoe as bets lock", () => {
  const ONE_DECK = { deckCount: 1 } as const;

  it("is whole on its first round", () => {
    const { shoe } = endOf(
      played(dealt(SIXTEEN_AGAINST_TEN, { rules: ONE_DECK }), [stand(1)]),
    );

    expect(shoe).toEqual({ cardsLeft: DECK_SIZE, hiLoCount: 0 });
  });

  it("has the count of every card out before the round", () => {
    // Five cards: 5, 6 and 2 add three, 7 nothing, and the ten takes one off.
    const first = played(
      dealt(["S5", "H7", "S6", "DT", "C2"], { rules: ONE_DECK }),
      [{ type: "hit", seat: 1 }, stand(1)],
    );

    const second = endOf(played(withBets(first.state, [1]), [stand(1)]));

    expect(second.shoe).toEqual({
      cardsLeft: DECK_SIZE - 5,
      hiLoCount: 2,
    });
  });

  describe("when it runs out during a round", () => {
    const { state, events } = shoeRunsOut();

    it("keeps the count that round's bets locked on", () => {
      // 32 cards went in two rounds: 16 tens, an ace, three sixes and twelve
      // that count nothing.
      const [, , ranOut] = events
        .map(roundResult)
        .filter((result) => result !== null);

      expect(ranOut?.shoe).toEqual({ cardsLeft: 20, hiLoCount: -14 });
    });

    it("starts over for the next round", () => {
      const next = endOf(
        played(withBets(state, SEAT_NUMBERS), SEAT_NUMBERS.map(leave)),
      );

      expect(next.shoe).toEqual({ cardsLeft: DECK_SIZE, hiLoCount: 0 });
    });
  });
});
