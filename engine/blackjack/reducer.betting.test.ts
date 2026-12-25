import { describe, expect, it } from "vitest";

import { joinRejection } from "./betting.ts";
import type { TableEvent } from "./events.ts";
import { reduce } from "./reducer.ts";
import { DEFAULT_TABLE_RULES } from "./rules.ts";
import { createTable } from "./state.ts";
import {
  applied,
  eventTypes,
  seatedTable,
  START_BALANCE_CENTS,
} from "./testing/tables.ts";

const NOW = 1_000_000;
const BET_CENTS = 1000;

describe("join", () => {
  it("seats a player with the host's balance", () => {
    const { state } = applied(seatedTable([]), {
      type: "join",
      seat: 2,
      balanceCents: 5000,
    });

    expect(state.seats[2]?.balanceCents).toBe(5000);
  });

  it("emits seatJoined with the balance", () => {
    const state = seatedTable([]);

    const { events } = applied(state, {
      type: "join",
      seat: 2,
      balanceCents: 5000,
    });

    expect(events).toEqual([
      { type: "seatJoined", seat: 2, balanceCents: 5000, seq: state.seq + 1 },
    ]);
  });

  it("refuses a seat outside the table", () => {
    expect(joinRejection(seatedTable([]), 8)).toBe("notAllowed");
  });

  it("throws on a negative balance, since only the host sets one", () => {
    expect(() =>
      reduce(seatedTable([]), { type: "join", seat: 1, balanceCents: -1 }, 0),
    ).toThrow("A join needs a whole, non-negative balance");
  });

  it("refuses a taken seat", () => {
    const state = seatedTable([2]);

    const result = reduce(state, { type: "join", seat: 2, balanceCents: 1 }, 0);

    expect(result).toEqual({ kind: "rejected", reason: "seatTaken" });
  });

  it("refuses a join while the first shuffle is pending", () => {
    const state = createTable(DEFAULT_TABLE_RULES);

    const result = reduce(state, { type: "join", seat: 1, balanceCents: 1 }, 0);

    expect(result).toEqual({ kind: "rejected", reason: "wrongPhase" });
  });
});

describe("credit", () => {
  it("adds the amount to the seat's balance", () => {
    const { state } = applied(seatedTable([2]), {
      type: "credit",
      seat: 2,
      amountCents: 5000,
    });

    expect(state.seats[2]?.balanceCents).toBe(START_BALANCE_CENTS + 5000);
  });

  it("emits seatCredited with the amount and the new balance", () => {
    const state = seatedTable([2]);

    const { events } = applied(state, {
      type: "credit",
      seat: 2,
      amountCents: 5000,
    });

    expect(events).toEqual([
      {
        type: "seatCredited",
        seat: 2,
        amountCents: 5000,
        balanceCents: START_BALANCE_CENTS + 5000,
        seq: state.seq + 1,
      },
    ]);
  });

  it("leaves a placed bet where it is", () => {
    const betting = applied(seatedTable([1, 2]), {
      type: "bet",
      seat: 1,
      amountCents: BET_CENTS,
    }).state;

    const { state } = applied(betting, {
      type: "credit",
      seat: 1,
      amountCents: 5000,
    });

    expect(state.seats[1]?.betCents).toBe(BET_CENTS);
  });

  it("refuses an empty seat", () => {
    const result = reduce(
      seatedTable([1]),
      { type: "credit", seat: 2, amountCents: 5000 },
      0,
    );

    expect(result).toEqual({ kind: "rejected", reason: "notSeated" });
  });

  it("refuses a credit during a round", () => {
    const inRound = applied(seatedTable([1]), {
      type: "bet",
      seat: 1,
      amountCents: BET_CENTS,
    }).state;

    const result = reduce(
      inRound,
      { type: "credit", seat: 1, amountCents: 5000 },
      0,
    );

    expect(result).toEqual({ kind: "rejected", reason: "wrongPhase" });
  });

  it("throws on an amount that isn't positive, since only the host credits", () => {
    expect(() =>
      reduce(seatedTable([1]), { type: "credit", seat: 1, amountCents: 0 }, 0),
    ).toThrow("A credit needs a whole, positive amount");
  });

  it("throws on an amount that isn't whole cents", () => {
    expect(() =>
      reduce(
        seatedTable([1]),
        { type: "credit", seat: 1, amountCents: 12.5 },
        0,
      ),
    ).toThrow("A credit needs a whole, positive amount");
  });
});

describe("bet", () => {
  it("takes the bet out of the balance", () => {
    const state = seatedTable([1, 2]);

    const { state: next } = applied(state, {
      type: "bet",
      seat: 1,
      amountCents: BET_CENTS,
    });

    expect(next.seats[1]?.balanceCents).toBe(START_BALANCE_CENTS - BET_CENTS);
  });

  it("emits betPlaced with the window's deadline on the first bet", () => {
    const state = seatedTable([1, 2]);

    const { events } = applied(
      state,
      { type: "bet", seat: 1, amountCents: BET_CENTS },
      NOW,
    );

    expect(events).toEqual([
      {
        type: "betPlaced",
        seat: 1,
        amountCents: BET_CENTS,
        balanceCents: START_BALANCE_CENTS - BET_CENTS,
        deadlineAt: NOW + DEFAULT_TABLE_RULES.bettingWindowMs,
        seq: state.seq + 1,
      },
    ]);
  });

  it("opens the betting window's deadline on the first bet", () => {
    const state = seatedTable([1, 2]);

    const { state: next } = applied(
      state,
      { type: "bet", seat: 1, amountCents: BET_CENTS },
      NOW,
    );

    expect(next.nextDeadline).toEqual({
      id: state.seq + 1,
      timer: "betting",
      at: NOW + DEFAULT_TABLE_RULES.bettingWindowMs,
    });
  });

  describe("a later bet", () => {
    const first = applied(
      seatedTable([1, 2, 3]),
      { type: "bet", seat: 1, amountCents: BET_CENTS },
      NOW,
    ).state;
    const later = applied(
      first,
      { type: "bet", seat: 2, amountCents: BET_CENTS },
      NOW + 5000,
    );

    it("leaves the deadline alone", () => {
      expect(later.state.nextDeadline).toEqual(first.nextDeadline);
    });

    it("emits betPlaced with no deadline", () => {
      expect(later.events[0]).toMatchObject({
        type: "betPlaced",
        deadlineAt: null,
      });
    });
  });

  it("returns the old bet when a bet is replaced", () => {
    const first = applied(seatedTable([1, 2]), {
      type: "bet",
      seat: 1,
      amountCents: BET_CENTS,
    }).state;

    const { state: next } = applied(first, {
      type: "bet",
      seat: 1,
      amountCents: 2500,
    });

    expect(next.seats[1]).toMatchObject({
      balanceCents: START_BALANCE_CENTS - 2500,
      betCents: 2500,
    });
  });

  it("lets a replacement bet use the money from the old bet", () => {
    let state = applied(seatedTable([1]), {
      type: "join",
      seat: 2,
      balanceCents: BET_CENTS,
    }).state;
    state = applied(state, {
      type: "bet",
      seat: 2,
      amountCents: BET_CENTS,
    }).state;

    const { state: next } = applied(state, {
      type: "bet",
      seat: 2,
      amountCents: BET_CENTS,
    });

    expect(next.seats[2]).toMatchObject({
      balanceCents: 0,
      betCents: BET_CENTS,
    });
  });

  it.each([
    ["under the minimum", 50, "betOutOfRange"],
    ["under zero", -1000, "betOutOfRange"],
    ["not whole credits", 1050, "betOutOfRange"],
    ["over the balance", 50_000, "insufficientBalance"],
  ] as const)("refuses a bet %s", (_case, amountCents, reason) => {
    const state = applied(seatedTable([1]), {
      type: "join",
      seat: 2,
      balanceCents: 10_000,
    }).state;

    const result = reduce(state, { type: "bet", seat: 2, amountCents }, 0);

    expect(result).toEqual({ kind: "rejected", reason });
  });

  it("refuses an out-of-range bet before checking the balance", () => {
    const state = applied(seatedTable([]), {
      type: "join",
      seat: 1,
      balanceCents: 100,
    }).state;

    const result = reduce(
      state,
      { type: "bet", seat: 1, amountCents: 1050 },
      0,
    );

    expect(result).toEqual({ kind: "rejected", reason: "betOutOfRange" });
  });

  it("takes a bet of the whole balance at a table without a maximum", () => {
    const state = seatedTable([1, 2], { balanceCents: 2_000_000 });

    const { state: next } = applied(state, {
      type: "bet",
      seat: 2,
      amountCents: 2_000_000,
    });

    expect(next.seats[2]?.betCents).toBe(2_000_000);
  });

  it("refuses a bet over the table's maximum", () => {
    const state = seatedTable([2], { rules: { maxBetCents: 50_000 } });

    const result = reduce(
      state,
      { type: "bet", seat: 2, amountCents: 60_000 },
      0,
    );

    expect(result).toEqual({ kind: "rejected", reason: "betOutOfRange" });
  });

  it("refuses a bet from an empty seat", () => {
    const result = reduce(
      seatedTable([1]),
      { type: "bet", seat: 2, amountCents: BET_CENTS },
      0,
    );

    expect(result).toEqual({ kind: "rejected", reason: "notSeated" });
  });
});

describe("withdrawBet", () => {
  const withBet = applied(seatedTable([1, 2]), {
    type: "bet",
    seat: 1,
    amountCents: BET_CENTS,
  }).state;

  it("returns the bet to the balance", () => {
    const { state } = applied(withBet, { type: "withdrawBet", seat: 1 });

    expect(state.seats[1]).toMatchObject({
      balanceCents: START_BALANCE_CENTS,
      betCents: null,
    });
  });

  it("emits betWithdrawn", () => {
    const { events } = applied(withBet, { type: "withdrawBet", seat: 1 });

    expect(eventTypes(events)).toEqual(["betWithdrawn"]);
  });

  it("refuses a withdraw with no bet placed", () => {
    const state = applied(seatedTable([1, 2]), {
      type: "bet",
      seat: 1,
      amountCents: BET_CENTS,
    }).state;

    const result = reduce(state, { type: "withdrawBet", seat: 2 }, 0);

    expect(result).toEqual({ kind: "rejected", reason: "notAllowed" });
  });

  it("refuses a withdraw on a waiting table as a bet that wasn't placed", () => {
    const result = reduce(
      seatedTable([1]),
      { type: "withdrawBet", seat: 1 },
      0,
    );

    expect(result).toEqual({ kind: "rejected", reason: "notAllowed" });
  });
});

describe("sitOut", () => {
  it("returns a bet already placed", () => {
    const state = applied(seatedTable([1, 2]), {
      type: "bet",
      seat: 2,
      amountCents: BET_CENTS,
    }).state;

    const { state: next } = applied(state, { type: "sitOut", seat: 2 });

    expect(next.seats[2]).toMatchObject({
      balanceCents: START_BALANCE_CENTS,
      betCents: null,
    });
  });

  it("refuses to sit out on a waiting table with no window open", () => {
    const result = reduce(seatedTable([1]), { type: "sitOut", seat: 1 }, 0);

    expect(result).toEqual({ kind: "rejected", reason: "wrongPhase" });
  });
});

describe("closing the betting window", () => {
  it("locks bets once every seated player has bet or sat out", () => {
    const state = applied(seatedTable([1, 2]), {
      type: "bet",
      seat: 1,
      amountCents: BET_CENTS,
    }).state;

    const { events } = applied(state, { type: "sitOut", seat: 2 });

    expect(eventTypes(events).slice(0, 2)).toEqual(["satOut", "betsLocked"]);
  });

  it("locks bets when the last undecided player leaves", () => {
    const state = applied(seatedTable([1, 2]), {
      type: "bet",
      seat: 1,
      amountCents: BET_CENTS,
    }).state;

    const { events } = applied(state, { type: "leave", seat: 2 });

    expect(eventTypes(events).slice(0, 2)).toEqual(["seatLeft", "betsLocked"]);
  });

  it("locks bets when the window's timer expires", () => {
    const state = applied(seatedTable([1, 2]), {
      type: "bet",
      seat: 1,
      amountCents: BET_CENTS,
    }).state;

    const { events } = applied(state, {
      type: "timerExpired",
      deadlineId: state.nextDeadline?.id ?? -1,
    });

    expect(eventTypes(events)[0]).toBe("betsLocked");
  });

  it("ignores a timer for a window that isn't open", () => {
    const state = applied(seatedTable([1, 2]), {
      type: "bet",
      seat: 1,
      amountCents: BET_CENTS,
    }).state;

    const result = applied(state, {
      type: "timerExpired",
      deadlineId: (state.nextDeadline?.id ?? 0) + 1,
    });

    expect(result).toEqual({ kind: "applied", state, events: [] });
  });

  describe("three missed windows in a row", () => {
    let state = seatedTable([1, 2]);
    let events: ReadonlyArray<TableEvent> = [];
    for (let window = 0; window < 3; window += 1) {
      state = applied(state, {
        type: "bet",
        seat: 1,
        amountCents: BET_CENTS,
      }).state;
      state = applied(state, { type: "withdrawBet", seat: 1 }).state;
      ({ state, events } = applied(state, {
        type: "timerExpired",
        deadlineId: state.nextDeadline?.id ?? -1,
      }));
    }

    it("release each seat right after the lock", () => {
      expect(eventTypes(events)).toEqual([
        "betsLocked",
        "seatReleased",
        "seatReleased",
      ]);
    });

    it("free the seats", () => {
      expect(state.seats).toEqual({});
    });
  });

  describe("when the last seated player leaves", () => {
    let state = applied(seatedTable([1, 2]), {
      type: "bet",
      seat: 1,
      amountCents: BET_CENTS,
    }).state;
    state = applied(state, { type: "withdrawBet", seat: 1 }).state;
    state = applied(state, { type: "leave", seat: 1 }).state;
    const last = applied(state, { type: "leave", seat: 2 });

    it("locks nothing", () => {
      expect(eventTypes(last.events)).toEqual(["seatLeft"]);
    });

    it("goes back to waiting", () => {
      expect(last.state.phase).toBe("waiting");
    });

    it("clears the betting deadline", () => {
      expect(last.state.nextDeadline).toBeNull();
    });
  });
});

describe("leave before bets lock", () => {
  const left = applied(
    applied(seatedTable([1, 2]), {
      type: "bet",
      seat: 2,
      amountCents: BET_CENTS,
    }).state,
    { type: "leave", seat: 2 },
  );

  it("frees the seat", () => {
    expect(left.state.seats[2]).toBeUndefined();
  });

  it("returns the bet with the balance in seatLeft", () => {
    expect(left.events[0]).toMatchObject({
      type: "seatLeft",
      seat: 2,
      balanceCents: START_BALANCE_CENTS,
    });
  });
});

describe("shuffle", () => {
  it("refuses a shuffle nobody asked for", () => {
    const result = reduce(seatedTable([]), { type: "shuffle", order: [] }, 0);

    expect(result).toEqual({ kind: "rejected", reason: "wrongPhase" });
  });

  it("throws on an order that isn't a permutation of the cards asked for", () => {
    const state = createTable(DEFAULT_TABLE_RULES);

    expect(() => reduce(state, { type: "shuffle", order: ["HA"] }, 0)).toThrow(
      "isn't a permutation",
    );
  });

  it("refuses a bet while a shuffle is pending", () => {
    const state = createTable(DEFAULT_TABLE_RULES);

    const result = reduce(
      state,
      { type: "bet", seat: 1, amountCents: BET_CENTS },
      0,
    );

    expect(result).toEqual({ kind: "rejected", reason: "wrongPhase" });
  });
});

describe("seq", () => {
  const state = seatedTable([1, 2]);
  const { state: next, events } = applied(
    applied(state, { type: "bet", seat: 1, amountCents: BET_CENTS }).state,
    { type: "sitOut", seat: 2 },
  );

  it("numbers each event one past the last", () => {
    expect(events.map((event) => event.seq)).toEqual(
      events.map((_event, index) => state.seq + 2 + index),
    );
  });

  it("leaves the state's seq at the last event's", () => {
    expect(next.seq).toBe(events.at(-1)?.seq);
  });
});
