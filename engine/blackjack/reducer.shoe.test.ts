import { describe, expect, it } from "vitest";

import { DECK } from "../cards.ts";
import type { TableEvent } from "./events.ts";
import type { TableIntent } from "./intents.ts";
import { actingHand } from "./play.ts";
import { reduce } from "./reducer.ts";
import { SEAT_NUMBERS } from "./rules.ts";
import type { Hand, TableState } from "./state.ts";
import { openTime, runScenario } from "./testing/scenarioRunner.ts";
import { loadScenarios } from "./testing/scenarios.ts";
import { applied, seatedTable } from "./testing/tables.ts";

function fail(): never {
  throw new Error("Missing scenario one-deck-shoe-runs-out");
}

const BET_CENTS = 1000;
const ONE_DECK = { deckCount: 1 } as const;
const ROUNDS = 8;

/** What the host or a player sends next to move the round along. */
function nextHostIntent(state: TableState): TableIntent {
  if (state.pendingShuffle !== null) {
    return { type: "shuffle", order: state.pendingShuffle };
  }
  const offer = state.round?.insurance.find(
    ({ answer }) => answer === "pending",
  );
  if (offer) {
    return { type: offer.kind, seat: offer.seat, take: false };
  }
  const hand = state.round && actingHand(state.round);
  if (hand) {
    return { type: "stand", seat: hand.seat };
  }
  throw new Error(`Nothing to send in phase ${state.phase}`);
}

type Played = { state: TableState; events: Array<TableEvent> };

/** Every seat bets and stands, and every mid-round shuffle comes back unshuffled. */
function playRoundToEnd(start: TableState): Played {
  let state = start;
  const events: Array<TableEvent> = [];
  for (const seat of SEAT_NUMBERS) {
    const step = applied(state, { type: "bet", seat, amountCents: BET_CENTS });
    state = step.state;
    events.push(...step.events);
  }
  while (state.round !== null) {
    const step = applied(state, nextHostIntent(state));
    state = step.state;
    events.push(...step.events);
  }
  return { state, events };
}

function playRounds(count: number): Array<TableEvent> {
  let state = seatedTable(SEAT_NUMBERS, { rules: ONE_DECK });
  const events: Array<TableEvent> = [];
  for (let round = 0; round < count; round += 1) {
    const played = playRoundToEnd(state);
    events.push(...played.events);
    state = played.state;
    if (state.pendingShuffle !== null) {
      const shuffled = applied(state, nextHostIntent(state));
      events.push(...shuffled.events);
      state = shuffled.state;
    }
  }
  return events;
}

/** A one-deck table right after the round that took the cut card out. */
function afterCutCardRound(): TableState {
  let state = seatedTable(SEAT_NUMBERS, { rules: ONE_DECK });
  for (let round = 0; round < ROUNDS; round += 1) {
    const played = playRoundToEnd(state);
    state = played.state;
    if (played.events.some((event) => event.type === "cutCardReached")) {
      return state;
    }
  }
  throw new Error(`The cut card didn't come out in ${ROUNDS} rounds`);
}

describe("a one-deck table with seven seats", () => {
  const events = playRounds(ROUNDS);

  it("starts a fresh shoe after the cut card comes out", () => {
    const shuffles = events.filter(
      (event) =>
        event.type === "shoeShuffled" && event.cardCount === DECK.length,
    );

    expect(shuffles.length).toBeGreaterThan(0);
  });
});

describe("after the cut card's round", () => {
  const state = afterCutCardRound();

  it("asks for the whole shoe", () => {
    expect(state.pendingShuffle).toHaveLength(DECK.length);
  });

  it("refuses a bet until the shuffle arrives", () => {
    const result = reduce(
      state,
      { type: "bet", seat: 1, amountCents: BET_CENTS },
      0,
    );

    expect(result).toEqual({ kind: "rejected", reason: "wrongPhase" });
  });

  it("refuses a join until the shuffle arrives", () => {
    const emptied = applied(state, { type: "leave", seat: 7 }).state;

    const result = reduce(
      emptied,
      { type: "join", seat: 7, balanceCents: BET_CENTS },
      0,
    );

    expect(result).toEqual({ kind: "rejected", reason: "wrongPhase" });
  });

  it("opens a betting window on the first bet after the shuffle", () => {
    const shuffled = applied(state, {
      type: "shuffle",
      order: state.pendingShuffle ?? [],
    }).state;

    const { state: next } = applied(shuffled, {
      type: "bet",
      seat: 1,
      amountCents: BET_CENTS,
    });

    expect(next.nextDeadline?.timer).toBe("betting");
  });
});

describe("a mid-round shuffle", () => {
  it("empties the discards it hands to the host", () => {
    const scenario = loadScenarios().find(
      ({ id }) => id === "one-deck-shoe-runs-out",
    );
    const discardsAtRequest: Array<number> = [];

    runScenario(scenario?.cases[0] ?? fail(), ({ state, events }) => {
      if (
        state.round !== null &&
        events.some((event) => event.type === "shuffleNeeded")
      ) {
        discardsAtRequest.push(state.shoe.discards.length);
      }
    });

    expect(discardsAtRequest).toEqual([0]);
  });
});

describe("the end of a round", () => {
  it("moves the round's cards into the discards", () => {
    const { state, events } = playRoundToEnd(
      seatedTable(SEAT_NUMBERS, { rules: ONE_DECK }),
    );

    const dealt = events.filter((event) => event.type === "cardDealt").length;
    expect(state.shoe.discards).toHaveLength(dealt);
  });
});

describe("a first round that uses every card", () => {
  // Seven seats split and hit through the whole deck before any round has
  // reached the discards.
  const RUN_OUT_ORDER: Hand = [
    "D7",
    "HJ",
    "H8",
    "ST",
    "S5",
    "DJ",
    "C9",
    "S4",
    "H7",
    "HK",
    "S2",
    "SQ",
    "D5",
    "HQ",
    "D9",
    "D4",
    "S9",
    "C2",
    "C6",
    "C4",
    "H9",
    "CT",
    "H5",
    "DT",
    "CJ",
    "HA",
    "DK",
    "CQ",
    "D8",
    "SJ",
    "C5",
    "DQ",
    "CK",
    "S7",
    "S3",
    "D2",
    "C7",
    "SK",
    "CA",
    "D6",
    "H3",
    "C3",
    "SA",
    "HT",
    "D3",
    "H6",
    "S8",
    "DA",
    "S6",
    "H2",
    "H4",
    "C8",
  ];
  const SPLIT_HEAVY = {
    deckCount: 1,
    maxSplitHands: 3,
    resplitAces: true,
    hitSplitAces: true,
  } as const;
  const SPLIT_FIRST: ReadonlyArray<"split" | "hit" | "stand"> = [
    "split",
    "hit",
    "stand",
  ];

  /** Each acting seat splits when it can, then hits, then stands. */
  function playSplittingRound(): Played & { requests: Array<Hand> } {
    let state = seatedTable(SEAT_NUMBERS, {
      rules: SPLIT_HEAVY,
      shoeTop: RUN_OUT_ORDER,
    });
    const events: Array<TableEvent> = [];
    const requests: Array<Hand> = [];
    const send = (intent: TableIntent): boolean => {
      const result = reduce(state, intent, openTime(state));
      if (result.kind === "rejected") {
        return false;
      }
      state = result.state;
      events.push(...result.events);
      return true;
    };
    for (const seat of SEAT_NUMBERS) {
      send({ type: "bet", seat, amountCents: BET_CENTS });
    }
    while (state.round !== null) {
      const hand = state.pendingShuffle === null && actingHand(state.round);
      if (!hand) {
        if (state.pendingShuffle !== null) {
          requests.push(state.pendingShuffle);
        }
        send(nextHostIntent(state));
        continue;
      }
      SPLIT_FIRST.some((type) => send({ type, seat: hand.seat }));
    }
    return { state, events, requests };
  }

  const { events, requests } = playSplittingRound();

  it("asks for one fresh deck when the discards are empty", () => {
    expect(requests[0]).toEqual(DECK);
  });

  it("settles the round", () => {
    expect(events.map(({ type }) => type)).toContain("roundEnded");
  });
});
