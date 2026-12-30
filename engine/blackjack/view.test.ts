import { describe, expect, it } from "vitest";

import { DECK } from "../cards.ts";
import type { SeatedAction, TableIntent } from "./intents.ts";
import { reduce } from "./reducer.ts";
import { createTableRules } from "./rules.ts";
import type { SeatNumber, TableRules } from "./rules.ts";
import { createTable, HOLE_CARD_INDEX } from "./state.ts";
import type { Hand, TableState } from "./state.ts";
import { openTime, runScenario } from "./testing/scenarioRunner.ts";
import { loadScenarios } from "./testing/scenarios.ts";
import { applied, seatedTable } from "./testing/tables.ts";
import { HIDDEN_CARD, redactEvent, viewFor } from "./view.ts";
import type { ClientCard, ClientEvent, TableView } from "./view.ts";

const BET_CENTS = 1000;
const SIX_DECKS = 6;

type CaseWalk = {
  readonly rules: TableRules;
  readonly states: Array<TableState>;
  readonly holeCardsInViews: Array<ClientCard | undefined>;
  readonly holeCardsInEvents: Array<ClientCard>;
  roundsEndedUnrevealed: number;
  readonly seqMismatches: Array<{ viewSeq: number; lastEventSeq: number }>;
};

/** Plays a scenario case and records what a client could see of the hole card. */
function walk(scenarioCase: Parameters<typeof runScenario>[0]): CaseWalk {
  const result: CaseWalk = {
    rules: createTableRules(scenarioCase.rules),
    states: [],
    holeCardsInViews: [],
    holeCardsInEvents: [],
    roundsEndedUnrevealed: 0,
    seqMismatches: [],
  };
  let dealerCards = 0;
  let revealed = false;
  runScenario(scenarioCase, ({ state, events }) => {
    for (const event of events.map(redactEvent)) {
      if (event.type === "betsLocked") {
        dealerCards = 0;
        revealed = false;
      } else if (event.type === "holeCardRevealed") {
        revealed = true;
      } else if (event.type === "roundEnded" && !revealed) {
        result.roundsEndedUnrevealed += 1;
      } else if (event.type === "cardDealt" && event.to === "dealer") {
        dealerCards += 1;
        if (dealerCards - 1 === HOLE_CARD_INDEX && !revealed) {
          result.holeCardsInEvents.push(event.card);
        }
      }
    }
    result.states.push(state);
    const lastEvent = events.at(-1);
    const viewSeq = viewFor(state, "spectator").seq;
    if (lastEvent && viewSeq !== lastEvent.seq) {
      result.seqMismatches.push({ viewSeq, lastEventSeq: lastEvent.seq });
    }
    const round = viewFor(state, "spectator").round;
    if (round && !round.holeCardRevealed && round.dealer.length > 1) {
      result.holeCardsInViews.push(round.dealer[HOLE_CARD_INDEX]);
    }
  });
  return result;
}

describe("every scenario", () => {
  const walks = loadScenarios().flatMap(({ cases }) => cases.map(walk));

  it("hides the hole card in every view before its reveal", () => {
    const cards = walks.flatMap(({ holeCardsInViews }) => holeCardsInViews);

    expect(new Set(cards)).toEqual(new Set([HIDDEN_CARD]));
  });

  it("hides the hole card in every redacted cardDealt", () => {
    const cards = walks.flatMap(({ holeCardsInEvents }) => holeCardsInEvents);

    expect(new Set(cards)).toEqual(new Set([HIDDEN_CARD]));
  });

  it("reveals the hole card before a round ends", () => {
    const unrevealed = walks.reduce(
      (total, { roundsEndedUnrevealed }) => total + roundsEndedUnrevealed,
      0,
    );

    expect(unrevealed).toBe(0);
  });

  it("gives every view the seq of the step's last event", () => {
    const mismatches = walks.flatMap(({ seqMismatches }) => seqMismatches);

    expect(mismatches).toEqual([]);
  });

  it("keeps every state the same through a JSON round trip", () => {
    const states = walks.flatMap(({ states }) => states);

    const wire = JSON.stringify(states);

    expect(JSON.parse(wire)).toStrictEqual(states);
  });

  it("never changes the rules the table was created with", () => {
    const changed = walks.filter(({ rules, states }) =>
      states.some(
        (state) => JSON.stringify(state.rules) !== JSON.stringify(rules),
      ),
    );

    expect(changed).toEqual([]);
  });
});

/** Seat 1 holds 8-8 against a dealer 7, with 9 in the hole. */
function onPairTurn(): TableState {
  return applied(seatedTable([1], { shoeTop: ["S8", "H7", "D8", "D9"] }), {
    type: "bet",
    seat: 1,
    amountCents: BET_CENTS,
  }).state;
}

/** Seat 1 holds 9-7 against a dealer ace, with insurance open. */
function onInsuranceWindow(): TableState {
  return applied(seatedTable([1], { shoeTop: ["S9", "HA", "D7", "D9"] }), {
    type: "bet",
    seat: 1,
    amountCents: BET_CENTS,
  }).state;
}

describe("viewFor", () => {
  it("keeps balance ids inside the engine", () => {
    const sent = JSON.stringify(viewFor(seatedTable([1]), [1]));

    expect(sent).not.toMatch(/"balance(Id|s)"/);
  });

  it("carries the state's seq", () => {
    const state = onPairTurn();

    expect(viewFor(state, [1]).seq).toBe(state.seq);
  });

  it("carries seq 0 on a table with no events", () => {
    const state = createTable(createTableRules({}));

    expect(viewFor(state, "spectator").seq).toBe(0);
  });

  it("gives a spectator no seat or actions", () => {
    const view = viewFor(onPairTurn(), "spectator");

    expect(view.you).toBeNull();
  });

  it("gives a viewer with no seats what a spectator sees", () => {
    const state = onPairTurn();

    expect(viewFor(state, [])).toEqual(viewFor(state, "spectator"));
  });

  it("lists a viewer's seats in seat order", () => {
    const view = viewFor(seatedTable([2, 5]), [5, 2]);

    expect(view.you?.seats.map(({ seat }) => seat)).toEqual([2, 5]);
  });

  it("gives each of a viewer's seats its own actions", () => {
    const state = applied(seatedTable([2, 5]), {
      type: "bet",
      seat: 2,
      amountCents: BET_CENTS,
    }).state;

    const view = viewFor(state, [2, 5]);

    expect(view.you?.seats).toEqual([
      { seat: 2, actions: ["withdrawBet", "sitOut", "leave"] },
      { seat: 5, actions: ["sitOut", "leave"] },
    ]);
  });

  it("hides the hole card while it's face down", () => {
    const view = viewFor(onPairTurn(), [1]);

    expect(view.round?.dealer).toEqual(["H7", HIDDEN_CARD]);
  });

  it("shows the hole card once it's revealed", () => {
    const state = onPairTurn();
    const revealed: TableState = state.round
      ? { ...state, round: { ...state.round, holeCardRevealed: true } }
      : state;

    const view = viewFor(revealed, [1]);

    expect(view.round?.dealer).toEqual(["H7", "D9"]);
  });

  it("counts the cards left in the shoe", () => {
    const view = viewFor(onPairTurn(), [1]);

    expect(view.shoe.remaining).toBe(DECK.length * SIX_DECKS - 4);
  });
});

/** Every event and view seat 1 gets in a round, up to the hole card's reveal. */
function sentBeforeReveal(
  shoeTop: Hand,
  intents: ReadonlyArray<TableIntent>,
): ReadonlyArray<ClientEvent | TableView> {
  let state = seatedTable([1], { shoeTop });
  const sent: Array<ClientEvent | TableView> = [];
  for (const intent of intents) {
    const step = applied(state, intent);
    const events = step.events.map(redactEvent);
    const reveal = events.findIndex(({ type }) => type === "holeCardRevealed");
    if (reveal !== -1) {
      return [...sent, ...events.slice(0, reveal)];
    }
    state = step.state;
    sent.push(...events, viewFor(state, [1]));
  }
  throw new Error("The hole card was never revealed");
}

describe("what a client is sent before the reveal", () => {
  const BET = { type: "bet", seat: 1, amountCents: BET_CENTS } as const;
  const INSURE = { type: "insurance", seat: 1, take: true } as const;
  const HIT = { type: "hit", seat: 1 } as const;
  const STAND = { type: "stand", seat: 1 } as const;
  const DOUBLE = { type: "double", seat: 1 } as const;
  const SURRENDER = { type: "surrender", seat: 1 } as const;

  it("is the same for any hole card under a ten", () => {
    const intents = [BET, HIT, STAND];

    const withFive = sentBeforeReveal(["S9", "HK", "D4", "D5", "C2"], intents);
    const withNine = sentBeforeReveal(["S9", "HK", "D4", "D9", "C2"], intents);

    expect(withFive).toEqual(withNine);
  });

  it("is the same for any hole card under an ace", () => {
    const intents = [BET, INSURE, HIT, STAND];

    const withFive = sentBeforeReveal(["S9", "HA", "D4", "D5", "C2"], intents);
    const withNine = sentBeforeReveal(["S9", "HA", "D4", "D9", "C2"], intents);

    expect(withFive).toEqual(withNine);
  });

  it("is the same for any hole card when a hand doubles", () => {
    const intents = [BET, DOUBLE];

    const withFive = sentBeforeReveal(["S5", "HK", "S6", "D5", "C2"], intents);
    const withNine = sentBeforeReveal(["S5", "HK", "S6", "D9", "C2"], intents);

    expect(withFive).toEqual(withNine);
  });

  it("is the same for any hole card when a hand surrenders", () => {
    const intents = [BET, SURRENDER];

    const withFive = sentBeforeReveal(["ST", "HK", "D6", "D5"], intents);
    const withNine = sentBeforeReveal(["ST", "HK", "D6", "D9"], intents);

    expect(withFive).toEqual(withNine);
  });
});

function onBettingWindow(): TableState {
  return applied(seatedTable([1, 2]), {
    type: "bet",
    seat: 1,
    amountCents: BET_CENTS,
  }).state;
}

describe("the view's deadline", () => {
  const DECISION_MS = 3000;

  it("is the betting window's from the first bet", () => {
    const state = onBettingWindow();

    expect(viewFor(state, "spectator").deadline).toEqual({
      timer: "betting",
      at: openTime(state) + state.rules.bettingWindowMs,
    });
  });

  it("is the insurance window's, counted from when the deal has landed", () => {
    const state = onInsuranceWindow();

    expect(viewFor(state, "spectator").deadline).toEqual({
      timer: "insurance",
      at: openTime(state) + state.rules.insuranceWindowMs,
    });
  });

  it("is the first turn's, counted from when the deal has landed", () => {
    const state = onPairTurn();

    expect(viewFor(state, "spectator").deadline).toEqual({
      timer: "turn",
      at: openTime(state) + state.rules.turnTimeoutMs,
    });
  });

  it.each(["hit", "split"] as const)(
    "is a whole turn from the time of a %s",
    (type) => {
      const turn = applied(
        seatedTable([1], { shoeTop: ["S2", "H7", "D2", "D9", "C3"] }),
        { type: "bet", seat: 1, amountCents: BET_CENTS },
      ).state;
      const now = openTime(turn) + DECISION_MS;

      const { state } = applied(turn, { type, seat: 1 }, now);

      expect(viewFor(state, "spectator").deadline).toEqual({
        timer: "turn",
        at: now + state.rules.turnTimeoutMs,
      });
    },
  );

  it("is null while the table waits for a first bet", () => {
    const state = seatedTable([1]);

    expect(state.nextDeadline?.timer).toBe("idle");
    expect(viewFor(state, [1]).deadline).toBeNull();
  });
});

/** The player actions the reducer accepts from a seat, found by trying each. */
function acceptedActions(state: TableState, seat: SeatNumber): Array<string> {
  const candidates: ReadonlyArray<SeatedAction> = [
    { type: "withdrawBet", seat },
    { type: "sitOut", seat },
    { type: "insurance", seat, take: true },
    { type: "evenMoney", seat, take: true },
    { type: "hit", seat },
    { type: "stand", seat },
    { type: "double", seat },
    { type: "split", seat },
    { type: "surrender", seat },
    { type: "leave", seat },
  ];
  return candidates.flatMap((action) =>
    reduce(state, action, openTime(state)).kind === "applied"
      ? [action.type]
      : [],
  );
}

describe("a round's record", () => {
  it("isn't in the event a client gets", () => {
    const { events } = applied(onPairTurn(), { type: "stand", seat: 1 });
    const ended = events.find((event) => event.type === "roundEnded");
    if (!ended) {
      throw new Error("The round didn't end");
    }

    expect(redactEvent(ended)).toStrictEqual({
      type: "roundEnded",
      seq: ended.seq,
      summary: ended.summary,
      endedAt: ended.endedAt,
    });
  });

  it("isn't in the view", () => {
    expect(viewFor(onPairTurn(), [1]).round).not.toHaveProperty("record");
  });
});

describe("the view's actions", () => {
  const states: ReadonlyArray<[string, TableState]> = [
    ["a waiting table", seatedTable([1])],
    [
      "an open betting window",
      applied(seatedTable([1, 2]), {
        type: "bet",
        seat: 1,
        amountCents: BET_CENTS,
      }).state,
    ],
    ["a turn on a pair", onPairTurn()],
    ["an insurance window", onInsuranceWindow()],
  ];

  it.each(states)("match what the reducer accepts on %s", (_, state) => {
    const view = viewFor(state, [1]);

    expect(view.you?.seats).toEqual([
      { seat: 1, actions: acceptedActions(state, 1) },
    ]);
  });
});
