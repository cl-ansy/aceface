import { describe, expect, it } from "vitest";

import { walletChange } from "./host.ts";
import { DEFAULT_TABLE_RULES } from "./rules.ts";
import type { TableRules } from "./rules.ts";
import type { TableState } from "./state.ts";
import { reduce } from "./reducer.ts";
import { openTime } from "./testing/scenarioRunner.ts";
import {
  applied,
  eventTypes,
  seatedTable,
  START_BALANCE_CENTS,
} from "./testing/tables.ts";

const BET_START = 1_000_000;
const HIT_TIME = BET_START + 5000;
const BET_CENTS = 1000;

// Seat 1 gets S5 and S6 for 11 against a dealer 7, so no peek, and hits a 2.
const SHOE_TOP = ["S5", "H7", "S6", "D9", "C2"] as const;

function onFirstTurn(): TableState {
  return applied(
    seatedTable([1], { shoeTop: SHOE_TOP }),
    { type: "bet", seat: 1, amountCents: BET_CENTS },
    BET_START,
  ).state;
}

// Seat 1 gets SA and DA against a dealer 9, no peek, splits them, and SA draws HA.
function onSplitAces(
  balanceCents: number,
  rules: Partial<TableRules>,
): TableState {
  const dealt = applied(
    seatedTable([1], {
      rules,
      shoeTop: ["SA", "C9", "DA", "C8", "HA", "S9"],
      balanceCents,
    }),
    { type: "bet", seat: 1, amountCents: BET_CENTS },
  ).state;
  return applied(dealt, { type: "split", seat: 1 }).state;
}

describe("turn deadlines", () => {
  it("opens the first turn with a turn deadline", () => {
    expect(onFirstTurn().nextDeadline?.timer).toBe("turn");
  });

  it("moves the deadline to the hit's time plus the timeout", () => {
    const { state } = applied(
      onFirstTurn(),
      { type: "hit", seat: 1 },
      HIT_TIME,
    );

    expect(state.nextDeadline?.at).toBe(
      HIT_TIME + DEFAULT_TABLE_RULES.turnTimeoutMs,
    );
  });

  it("gives the deadline after a hit the new turnStarted's seq as its id", () => {
    const { state, events } = applied(
      onFirstTurn(),
      { type: "hit", seat: 1 },
      HIT_TIME,
    );

    const turnStarted = events.find((event) => event.type === "turnStarted");
    expect(state.nextDeadline?.id).toBe(turnStarted?.seq);
  });

  it("ignores the previous turn's timer after a hit", () => {
    const state = onFirstTurn();
    const staleId = state.nextDeadline?.id ?? -1;
    const afterHit = applied(state, { type: "hit", seat: 1 }, HIT_TIME).state;

    const result = applied(afterHit, {
      type: "timerExpired",
      deadlineId: staleId,
    });

    expect(result).toEqual({ kind: "applied", state: afterHit, events: [] });
  });

  describe("when its own turn's timer expires", () => {
    const state = onFirstTurn();
    const { events } = applied(state, {
      type: "timerExpired",
      deadlineId: state.nextDeadline?.id ?? -1,
    });

    it("stands the hand", () => {
      expect(eventTypes(events)).toContain("handStood");
    });

    it("plays the round out", () => {
      expect(eventTypes(events).at(-1)).toBe("roundEnded");
    });
  });

  describe("when another seat leaves", () => {
    const state = applied(onFirstTurn(), {
      type: "join",
      seat: 2,
      balanceCents: BET_CENTS,
    }).state;
    const left = applied(state, { type: "leave", seat: 2 });

    it("emits only seatLeft", () => {
      expect(eventTypes(left.events)).toEqual(["seatLeft"]);
    });

    it("keeps the acting hand's deadline", () => {
      expect(left.state.nextDeadline).toEqual(state.nextDeadline);
    });
  });
});

describe("after a surrender", () => {
  it("starts the next player's turn with a whole deadline", () => {
    // Seats 1 and 2 hold 16 and 19 against a dealer 7.
    let state = seatedTable([1, 2], {
      shoeTop: ["ST", "HT", "D7", "C6", "S9", "CK"],
    });
    for (const seat of [1, 2] as const) {
      state = applied(
        state,
        { type: "bet", seat, amountCents: BET_CENTS },
        BET_START,
      ).state;
    }

    const { events } = applied(state, { type: "surrender", seat: 1 }, HIT_TIME);

    expect(events).toMatchObject([
      { type: "handSurrendered", seat: 1 },
      { type: "turnStarted", seat: 2, deadlineAt: HIT_TIME + 25_000 },
    ]);
  });
});

describe("when a player who sat the round out leaves during it", () => {
  const betting = applied(seatedTable([1, 2], { shoeTop: SHOE_TOP }), {
    type: "bet",
    seat: 1,
    amountCents: BET_CENTS,
  }).state;
  const dealt = applied(betting, { type: "sitOut", seat: 2 }).state;
  const left = applied(dealt, { type: "leave", seat: 2 });

  it("cashes them out at once", () => {
    expect(left.events.map(walletChange)).toEqual([
      { kind: "cashOut", seat: 2, cents: 100_000 },
    ]);
  });

  it("doesn't count them as gone from the round", () => {
    expect(left.state.round?.departedSeats).toEqual([]);
  });
});

describe("double", () => {
  it.each([
    {
      name: "8 isn't allowed under either rule",
      cards: ["S5", "D3"],
      allowedBy: [],
    },
    {
      name: "9 is allowed under nineToEleven only",
      cards: ["S5", "D4"],
      allowedBy: ["nineToEleven"],
    },
    {
      name: "10 is allowed under both rules",
      cards: ["S6", "D4"],
      allowedBy: ["nineToEleven", "tenToEleven"],
    },
    {
      name: "11 is allowed under both rules",
      cards: ["S6", "D5"],
      allowedBy: ["nineToEleven", "tenToEleven"],
    },
    {
      name: "12 isn't allowed under either rule",
      cards: ["ST", "D2"],
      allowedBy: [],
    },
  ] as const)("on $name", ({ cards: [first, second], allowedBy }) => {
    const limits = ["nineToEleven", "tenToEleven"] as const;

    const allowing = limits.filter((doubleOn) => {
      const table = seatedTable([1], {
        rules: { doubleOn },
        shoeTop: [first, "H7", second, "D9"],
      });
      const { state } = applied(table, {
        type: "bet",
        seat: 1,
        amountCents: BET_CENTS,
      });
      const result = reduce(
        state,
        { type: "double", seat: 1 },
        openTime(state),
      );
      return result.kind === "applied";
    });

    expect(allowing).toEqual(allowedBy);
  });

  it("emits handDoubled with the doubled bet and the balance after it", () => {
    const { events } = applied(onFirstTurn(), { type: "double", seat: 1 });

    expect(events[0]).toMatchObject({
      type: "handDoubled",
      betCents: BET_CENTS * 2,
      balanceCents: START_BALANCE_CENTS - BET_CENTS * 2,
    });
  });

  it("refuses a double after a hit", () => {
    const afterHit = applied(onFirstTurn(), { type: "hit", seat: 1 }).state;

    const result = reduce(
      afterHit,
      { type: "double", seat: 1 },
      openTime(afterHit),
    );

    expect(result).toEqual({ kind: "rejected", reason: "notAllowed" });
  });
});

describe("split", () => {
  // Seat 1 holds 8-8 against a dealer 7.
  const pair = applied(
    seatedTable([1], { shoeTop: ["S8", "H7", "D8", "D9", "C3", "C4"] }),
    { type: "bet", seat: 1, amountCents: BET_CENTS },
  ).state;

  it("emits handSplit with the new hand's bet and the balance after it", () => {
    const { events } = applied(pair, { type: "split", seat: 1 });

    expect(events[0]).toMatchObject({
      type: "handSplit",
      hand: 0,
      newHand: 1,
      betCents: BET_CENTS,
      balanceCents: START_BALANCE_CENTS - BET_CENTS * 2,
    });
  });

  it("refuses to split cards of different values", () => {
    const state = onFirstTurn();

    const result = reduce(state, { type: "split", seat: 1 }, openTime(state));

    expect(result).toEqual({ kind: "rejected", reason: "notAllowed" });
  });
});

describe("a split ace that can be split again", () => {
  it("can't be hit while it waits", () => {
    const table = seatedTable([1], {
      rules: { resplitAces: true },
      shoeTop: ["SA", "C9", "DA", "C8", "HA"],
    });
    const dealt = applied(table, {
      type: "bet",
      seat: 1,
      amountCents: BET_CENTS,
    }).state;
    const { state } = applied(dealt, { type: "split", seat: 1 });

    const result = reduce(state, { type: "hit", seat: 1 }, openTime(state));

    expect(result).toEqual({ kind: "rejected", reason: "notAllowed" });
  });
});

describe("a split ace that draws another ace", () => {
  it("waits when the balance covers exactly one more bet", () => {
    const { round } = onSplitAces(3000, { resplitAces: true });

    expect(round?.hands[0]?.status).toBe("acting");
  });

  it("stands when the balance is a cent short of one more bet", () => {
    const { lastRound } = onSplitAces(2999, { resplitAces: true });

    expect(lastRound?.hands[0]).toMatchObject({
      cards: ["SA", "HA"],
      result: "lose",
    });
  });

  it("waits a cent short when the table lets split aces hit", () => {
    const { round } = onSplitAces(2999, {
      resplitAces: true,
      hitSplitAces: true,
    });

    expect(round?.hands[0]?.status).toBe("acting");
  });
});

describe("the last round", () => {
  // Seat 1 stands on 5-6 against a dealer 9 with 7 in the hole.
  const dealt = applied(
    seatedTable([1], { shoeTop: ["H5", "S9", "D6", "C7"] }),
    { type: "bet", seat: 1, amountCents: BET_CENTS },
  ).state;
  const settled = applied(dealt, { type: "stand", seat: 1 });

  it("stays in state once the round ends", () => {
    const ended = settled.events.find((event) => event.type === "roundEnded");

    expect(settled.state.lastRound).toEqual(
      ended?.type === "roundEnded" ? ended.summary : undefined,
    );
  });

  it("clears when the next round's bets lock", () => {
    const { state } = applied(settled.state, {
      type: "bet",
      seat: 1,
      amountCents: BET_CENTS,
    });

    expect(state.lastRound).toBeNull();
  });

  it("records a seat whose player left mid-round", () => {
    const { state } = applied(dealt, { type: "leave", seat: 1 });

    expect(state.lastRound?.departedSeats).toEqual([1]);
  });

  it("records a pushed hand's bet", () => {
    // Seat 1's ten-7 against a dealer ten-7.
    const pushing = applied(
      seatedTable([1], { shoeTop: ["HT", "S7", "D7", "CT"] }),
      { type: "bet", seat: 1, amountCents: BET_CENTS },
    ).state;

    const { state } = applied(pushing, { type: "stand", seat: 1 });

    expect(state.lastRound?.hands[0]).toMatchObject({
      result: "push",
      betCents: BET_CENTS,
      doubled: false,
    });
  });

  it("records a doubled hand with its doubled bet", () => {
    const { state } = applied(dealt, { type: "double", seat: 1 });

    expect(state.lastRound?.hands[0]).toMatchObject({
      betCents: BET_CENTS * 2,
      doubled: true,
    });
  });

  it("marks a natural that pushed against a dealer blackjack", () => {
    // Seat 1 gets A-K, the dealer K up with an ace in the hole.
    const { state } = applied(
      seatedTable([1], { shoeTop: ["HA", "SK", "DK", "DA"] }),
      { type: "bet", seat: 1, amountCents: BET_CENTS },
    );

    expect(state.lastRound?.hands[0]).toMatchObject({
      result: "push",
      natural: true,
    });
  });
});
