import { describe, expect, it } from "vitest";

import { DECK } from "../cards.ts";
import type { Shuffle } from "../shoe.ts";
import {
  answerShuffles,
  applyIntent,
  MAX_SEATS_PER_PLAYER,
  openTable,
  roundResult,
  sitRejection,
  walletChange,
  withTimeLimits,
} from "./host.ts";
import type { TableEvent } from "./events.ts";
import type { TableIntent } from "./intents.ts";
import type { ReduceResult } from "./reducer.ts";
import {
  createTableRules,
  DEFAULT_TABLE_RULES,
  SEAT_NUMBERS,
} from "./rules.ts";
import { createTable } from "./state.ts";
import type { Hand, RoundSummary, TableState } from "./state.ts";
import { openTime } from "./testing/scenarioRunner.ts";
import { applied, eventTypes, seatedTable } from "./testing/tables.ts";
import { viewFor } from "./view.ts";

const NOW = 0;
const BET_CENTS = 1000;
const STALE_DEADLINE_ID = -1;
const ONE_DECK = { deckCount: 1 } as const;
// The seat gets 10-9 against the dealer's 10-7: no natural, so it can stand.
const STAND_SHOE: Hand = ["ST", "DT", "H9", "C7"];

// The seat gets 10-9 against the dealer's 10-6, so the dealer has to draw.
const DEALER_DRAWS_SHOE: Hand = ["ST", "DT", "H9", "C6"];
const SHOE_EVENTS: ReadonlySet<string> = new Set([
  "shuffleNeeded",
  "shoeShuffled",
  "roundEnded",
]);

const inOrder = (cards: Hand) => cards;

/** Seat 1 waiting to act in a round that has already taken out the cut card. */
function lastRoundOfShoe(shoeTop = STAND_SHOE): TableState {
  const seated = seatedTable([1], { rules: ONE_DECK, shoeTop });
  const { state } = applied(seated, {
    type: "bet",
    seat: 1,
    amountCents: BET_CENTS,
  });
  return { ...state, shoe: { ...state.shoe, cutCardReached: true } };
}

/** The same with the dealer still to draw, and every card not on the table in the discards. */
function outOfCardsMidRound(): TableState {
  const state = lastRoundOfShoe(DEALER_DRAWS_SHOE);
  const { cards, dealt } = state.shoe;
  return {
    ...state,
    shoe: {
      ...state.shoe,
      cards: cards.slice(0, dealt),
      discards: cards.slice(dealt),
    },
  };
}

function standOnLastRound(shuffle: Shuffle): ReduceResult {
  const state = lastRoundOfShoe();
  return applyIntent(
    state,
    { type: "stand", seat: 1 },
    openTime(state),
    shuffle,
  );
}

describe("withTimeLimits", () => {
  const LIMITS = {
    bettingWindowMs: 30_000,
    insuranceWindowMs: 25_000,
    turnTimeoutMs: 45_000,
  };

  it("keeps the stored rules but for the time limits", () => {
    const state = lastRoundOfShoe();
    const config = createTableRules({
      ...LIMITS,
      deckCount: 8,
      dealerHitsSoft17: true,
      minBetCents: 500,
    });

    expect(withTimeLimits(state, config)).toEqual({
      ...state,
      rules: { ...state.rules, ...LIMITS },
    });
  });

  it("keeps decisions already stored with basic strategy's pick as basic", () => {
    const start = lastRoundOfShoe(["S5", "H7", "S6", "D9", "C2"]);
    const { state } = applied(start, { type: "hit", seat: 1 });

    const loaded = withTimeLimits(state, state.rules);

    expect(loaded.round?.record?.decisions).toEqual([
      { hand: 0, move: "H", basic: "D" },
    ]);
  });

  it("plays with the config's value for a rule it was stored without", () => {
    const table = seatedTable([1]);
    const storedJson = JSON.stringify({
      ...table,
      rules: { ...table.rules, minBetCents: undefined },
    });
    const stored: TableState = JSON.parse(storedJson);
    const loaded = withTimeLimits(
      stored,
      createTableRules({ minBetCents: 500 }),
    );

    const result = applyIntent(
      loaded,
      { type: "bet", seat: 1, amountCents: 100 },
      NOW,
      inOrder,
    );

    expect(result).toEqual({ kind: "rejected", reason: "betOutOfRange" });
  });

  it("gives the next turn the new limit", () => {
    const state = withTimeLimits(
      seatedTable([1], { shoeTop: STAND_SHOE }),
      createTableRules(LIMITS),
    );

    const { state: dealt } = applied(state, {
      type: "bet",
      seat: 1,
      amountCents: BET_CENTS,
    });

    expect(dealt.nextDeadline?.at).toBe(openTime(dealt) + LIMITS.turnTimeoutMs);
  });
});

describe("applyIntent", () => {
  it("answers the shuffle an intent leads to after the intent's own events", () => {
    const result = standOnLastRound(inOrder);

    const events = result.kind === "applied" ? result.events : [];
    expect(eventTypes(events).slice(-3)).toEqual([
      "roundEnded",
      "shuffleNeeded",
      "shoeShuffled",
    ]);
  });

  it("returns a state that isn't waiting on a shuffle", () => {
    const result = standOnLastRound(inOrder);

    expect(result).toMatchObject({
      kind: "applied",
      state: { pendingShuffle: null },
    });
  });

  it("loads the shoe in the shuffle's order", () => {
    const result = standOnLastRound((cards) => cards.toReversed());

    expect(result).toMatchObject({
      state: { shoe: { cards: DECK.toReversed() } },
    });
  });

  it.each(["hit", "leave"] as const)(
    "answers the shuffle a %s needs mid-round and the one the round ends with",
    (type) => {
      const state = outOfCardsMidRound();

      const result = applyIntent(
        state,
        { type, seat: 1 },
        openTime(state),
        inOrder,
      );

      const events = result.kind === "applied" ? result.events : [];
      expect(
        eventTypes(events).filter((event) => SHOE_EVENTS.has(event)),
      ).toEqual([
        "shuffleNeeded",
        "shoeShuffled",
        "roundEnded",
        "shuffleNeeded",
        "shoeShuffled",
      ]);
    },
  );

  it("returns the same state object for a stale timer", () => {
    const state = lastRoundOfShoe();

    const result = applyIntent(
      state,
      { type: "timerExpired", deadlineId: STALE_DEADLINE_ID },
      NOW,
      inOrder,
    );

    expect(result.kind === "applied" && result.state).toBe(state);
  });

  it("returns the reason for a refused intent", () => {
    const result = applyIntent(
      seatedTable([1]),
      { type: "stand", seat: 1 },
      NOW,
      inOrder,
    );

    expect(result).toEqual({ kind: "rejected", reason: "wrongPhase" });
  });

  it("throws on a shuffle that loses cards", () => {
    expect(() => standOnLastRound(() => [])).toThrow("isn't a permutation");
  });
});

describe("answerShuffles", () => {
  it("shuffles a new table's shoe", () => {
    const { events } = answerShuffles(
      createTable(createTableRules(ONE_DECK)),
      NOW,
      inOrder,
    );

    expect(eventTypes(events)).toEqual(["shoeShuffled"]);
  });

  it("leaves a table with no shuffle pending as it is", () => {
    const state = seatedTable([1]);

    expect(answerShuffles(state, NOW, inOrder)).toEqual({ state, events: [] });
  });
});

describe("openTable", () => {
  it("opens a table that isn't waiting on a shuffle", () => {
    const state = openTable(createTableRules(ONE_DECK), NOW, inOrder);

    expect(state).toMatchObject({
      pendingShuffle: null,
      shoe: { cards: DECK },
    });
  });
});

describe("sitRejection", () => {
  const { minBetCents } = DEFAULT_TABLE_RULES;
  const ALLOWED_SEATS = SEAT_NUMBERS.slice(0, MAX_SEATS_PER_PLAYER);

  it("lets a player with no seat sit with the minimum bet", () => {
    expect(sitRejection(DEFAULT_TABLE_RULES, [], minBetCents)).toBeNull();
  });

  it("refuses a player who holds as many seats as they can", () => {
    expect(sitRejection(DEFAULT_TABLE_RULES, ALLOWED_SEATS, minBetCents)).toBe(
      "seatLimit",
    );
  });

  it("refuses a wallet under the minimum bet", () => {
    expect(sitRejection(DEFAULT_TABLE_RULES, [], minBetCents - 1)).toBe(
      "balanceTooLow",
    );
  });
});

describe("walletChange", () => {
  const BALANCE_CENTS = 5000;
  const CREDIT_CENTS = 2000;
  const settled = {
    type: "handSettled",
    seq: 1,
    seat: 1,
    hand: 0,
    result: "win",
    netCents: 1000,
    creditCents: CREDIT_CENTS,
  } as const;
  const insurance = {
    type: "insuranceSettled",
    seq: 1,
    seat: 1,
    netCents: 1000,
    creditCents: CREDIT_CENTS,
  } as const;

  it("takes the seat's balance out as a player sits", () => {
    expect(
      walletChange({
        type: "seatJoined",
        seq: 1,
        seat: 1,
        balanceCents: BALANCE_CENTS,
      }),
    ).toEqual({ kind: "buyIn", seat: 1, cents: -BALANCE_CENTS });
  });

  it.each(["seatLeft", "seatReleased"] as const)(
    "brings the seat's balance back on %s",
    (type) => {
      expect(
        walletChange({
          type,
          seq: 1,
          seat: 1,
          balanceCents: BALANCE_CENTS,
        }),
      ).toEqual({ kind: "cashOut", seat: 1, cents: BALANCE_CENTS });
    },
  );

  it.each([settled, insurance])(
    "brings back what a $type pays a player who has left",
    (event) => {
      expect(walletChange({ ...event, balanceCents: null })).toEqual({
        kind: "settlement",
        seat: 1,
        cents: CREDIT_CENTS,
      });
    },
  );

  it.each([settled, insurance])(
    "leaves a $type at the seat while its player is in it",
    (event) => {
      expect(
        walletChange({ ...event, balanceCents: BALANCE_CENTS }),
      ).toBeNull();
    },
  );

  it("leaves a bet at the seat", () => {
    expect(
      walletChange({
        type: "betPlaced",
        seq: 1,
        seat: 1,
        amountCents: BET_CENTS,
        balanceCents: BALANCE_CENTS,
        deadlineAt: null,
      }),
    ).toBeNull();
  });

  // Seat 3 gets 20 and seat 5 gets 18. The dealer busts on 6-10-9.
  const BOTH_WIN_SHOE: Hand = ["ST", "S9", "D6", "HT", "D9", "CT", "C9"];

  it("moves a departed player's winnings past the player now in their seat", () => {
    let state = seatedTable([3, 5], { shoeTop: BOTH_WIN_SHOE });
    const intents: ReadonlyArray<TableIntent> = [
      { type: "bet", seat: 3, amountCents: BET_CENTS },
      { type: "bet", seat: 5, amountCents: BET_CENTS },
      { type: "leave", seat: 3 },
      { type: "join", seat: 3, balanceCents: BALANCE_CENTS },
    ];
    for (const intent of intents) {
      state = applied(state, intent).state;
    }

    const settledRound = applied(state, { type: "stand", seat: 5 });

    expect({
      changes: settledRound.events.map(walletChange).filter(Boolean),
      newPlayerCents: viewFor(settledRound.state, []).seats[3]?.balanceCents,
    }).toEqual({
      changes: [{ kind: "settlement", seat: 3, cents: 2 * BET_CENTS }],
      newPlayerCents: BALANCE_CENTS,
    });
  });

  it("moves a departed player's insurance past the player now in their seat", () => {
    // Seat 3 gets 19 and seat 5 gets 18. The dealer has A-K.
    let state = seatedTable([3, 5], {
      shoeTop: ["ST", "S9", "HA", "H9", "D9", "CK"],
    });
    const intents: ReadonlyArray<TableIntent> = [
      { type: "bet", seat: 3, amountCents: BET_CENTS },
      { type: "bet", seat: 5, amountCents: BET_CENTS },
      { type: "insurance", seat: 3, take: true },
      { type: "leave", seat: 3 },
      { type: "join", seat: 3, balanceCents: BALANCE_CENTS },
    ];
    for (const intent of intents) {
      state = applied(state, intent).state;
    }

    const settledRound = applied(state, {
      type: "insurance",
      seat: 5,
      take: false,
    });

    expect({
      changes: settledRound.events.map(walletChange).filter(Boolean),
      newPlayerCents: viewFor(settledRound.state, []).seats[3]?.balanceCents,
    }).toEqual({
      changes: [
        { kind: "settlement", seat: 3, cents: 0 },
        { kind: "settlement", seat: 3, cents: 1500 },
      ],
      newPlayerCents: 5000,
    });
  });

  it("settles a seat two players left once, for the hand's own bet", () => {
    let state = seatedTable([3, 5], { shoeTop: BOTH_WIN_SHOE });
    const events: Array<TableEvent> = [];
    const intents: ReadonlyArray<TableIntent> = [
      { type: "bet", seat: 3, amountCents: BET_CENTS },
      { type: "bet", seat: 5, amountCents: BET_CENTS },
      { type: "leave", seat: 3 },
      { type: "join", seat: 3, balanceCents: BALANCE_CENTS },
      { type: "leave", seat: 3 },
      { type: "stand", seat: 5 },
    ];
    for (const intent of intents) {
      const result = applied(state, intent);
      state = result.state;
      events.push(...result.events);
    }

    const settlements = events.flatMap((event) => {
      const change = walletChange(event);
      return change?.kind === "settlement" ? [change] : [];
    });

    expect(settlements).toEqual([
      { kind: "settlement", seat: 3, cents: 2 * BET_CENTS },
    ]);
  });
});

describe("roundResult", () => {
  const hand = {
    hand: 0,
    cards: ["HT", "S9"],
    betCents: BET_CENTS,
    doubled: false,
    natural: false,
  } as const;
  const summary: RoundSummary = {
    dealer: ["SA", "HK"],
    hands: [
      { ...hand, seat: 3, result: "lose", netCents: -1000 },
      { ...hand, seat: 3, hand: 1, result: "lose", netCents: -1000 },
      { ...hand, seat: 5, hand: 2, result: "lose", netCents: -1000 },
    ],
    insurance: [{ seat: 3, netCents: 1000 }],
    departedSeats: [],
  };

  function resultOf(changes: Partial<RoundSummary>) {
    return roundResult({
      type: "roundEnded",
      seq: 1,
      summary: { ...summary, ...changes },
      endedAt: 0,
      record: null,
    });
  }

  it("adds up each seat's hands and insurance", () => {
    expect(resultOf({})?.seats).toEqual([
      { seat: 3, wageredCents: 2500, netCents: -1000 },
      { seat: 5, wageredCents: 1000, netCents: -1000 },
    ]);
  });

  it("counts an insurance bet that lost", () => {
    const result = resultOf({ insurance: [{ seat: 5, netCents: -500 }] });

    expect(result?.seats[1]).toEqual({
      seat: 5,
      wageredCents: 1500,
      netCents: -1500,
    });
  });

  it("counts a doubled hand's whole bet", () => {
    const result = resultOf({
      hands: [
        {
          ...hand,
          seat: 3,
          betCents: 2 * BET_CENTS,
          doubled: true,
          result: "win",
          netCents: 2 * BET_CENTS,
        },
      ],
      insurance: [],
    });

    expect(result?.seats).toEqual([
      { seat: 3, wageredCents: 2000, netCents: 2000 },
    ]);
  });

  it.each<{ name: string; dealer: Hand; outcome: string }>([
    { name: "a blackjack", dealer: ["SA", "HK"], outcome: "blackjack" },
    { name: "a bust", dealer: ["ST", "H6", "D9"], outcome: "bust" },
    { name: "a drawn 21", dealer: ["S7", "H7", "D7"], outcome: "21" },
    { name: "a soft 17", dealer: ["SA", "H6"], outcome: "17" },
    {
      name: "a total nobody was left to beat",
      dealer: ["ST", "H3"],
      outcome: "13",
    },
  ])("calls $name $outcome", ({ dealer, outcome }) => {
    expect(resultOf({ dealer })?.outcome).toBe(outcome);
  });

  it("gives the round's summary", () => {
    expect(resultOf({})?.summary).toEqual(summary);
  });

  it("gives a row for each hand", () => {
    const natural = { ...hand, seat: 3, natural: true } as const;
    const doubled = { ...hand, seat: 5, hand: 1, doubled: true } as const;

    const result = roundResult({
      type: "roundEnded",
      seq: 1,
      summary: {
        ...summary,
        hands: [
          { ...natural, result: "blackjack", netCents: 1500 },
          { ...doubled, result: "win", netCents: BET_CENTS },
        ],
        insurance: [],
      },
      endedAt: 0,
      record: {
        cardsLeft: 200,
        hiLoCount: -3,
        decisions: [
          { hand: 0, move: "N", basic: "N" },
          { hand: 1, move: "H", basic: "S" },
          { hand: 1, move: "D", basic: "H" },
        ],
        departedBalances: {},
      },
    });

    expect(result?.hands).toStrictEqual([
      {
        seat: 3,
        hand: 0,
        betCents: BET_CENTS,
        netCents: 1500,
        result: "blackjack",
        isDoubled: false,
        isNatural: true,
        moves: "N",
        basicMoves: "N",
      },
      {
        seat: 5,
        hand: 1,
        betCents: BET_CENTS,
        netCents: BET_CENTS,
        result: "win",
        isDoubled: true,
        isNatural: false,
        moves: "HD",
        basicMoves: "SH",
      },
    ]);
  });

  it("has no hands or shoe for a round with no record", () => {
    expect(resultOf({})).toMatchObject({ hands: [], shoe: null });
  });

  it("gives nothing for an event that doesn't end a round", () => {
    expect(roundResult({ type: "betsLocked", seq: 1 })).toBeNull();
  });
});
