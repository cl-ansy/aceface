import { describe, expect, it } from "vitest";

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
    const state = seatedTable([]);

    const { state: next, events } = applied(state, {
      type: "join",
      seat: 2,
      balanceCents: 5000,
    });

    expect(next.seats[2]?.balanceCents).toBe(5000);
    expect(events).toEqual([
      { type: "seatJoined", seat: 2, balanceCents: 5000, seq: state.seq + 1 },
    ]);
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

  it("opens the betting window on the first bet", () => {
    const state = seatedTable([1, 2]);

    const { state: next, events } = applied(
      state,
      { type: "bet", seat: 1, amountCents: BET_CENTS },
      NOW,
    );

    const deadlineAt = NOW + DEFAULT_TABLE_RULES.bettingWindowMs;
    expect(events).toEqual([
      {
        type: "betPlaced",
        seat: 1,
        amountCents: BET_CENTS,
        balanceCents: START_BALANCE_CENTS - BET_CENTS,
        deadlineAt,
        seq: state.seq + 1,
      },
    ]);
    expect(next.nextDeadline).toEqual({
      id: state.seq + 1,
      timer: "betting",
      at: deadlineAt,
    });
  });

  it("leaves the deadline alone on a later bet", () => {
    const first = applied(
      seatedTable([1, 2, 3]),
      { type: "bet", seat: 1, amountCents: BET_CENTS },
      NOW,
    ).state;

    const { state: next, events } = applied(
      first,
      { type: "bet", seat: 2, amountCents: BET_CENTS },
      NOW + 5000,
    );

    expect(next.nextDeadline).toEqual(first.nextDeadline);
    expect(events[0]).toMatchObject({ type: "betPlaced", deadlineAt: null });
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

  it.each([
    ["under the minimum", 50, "betOutOfRange"],
    ["over the maximum", 60_000, "betOutOfRange"],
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
      { type: "bet", seat: 1, amountCents: 60_000 },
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
  it("returns the bet to the balance", () => {
    const state = applied(seatedTable([1, 2]), {
      type: "bet",
      seat: 1,
      amountCents: BET_CENTS,
    }).state;

    const { state: next, events } = applied(state, {
      type: "withdrawBet",
      seat: 1,
    });

    expect(next.seats[1]).toMatchObject({
      balanceCents: START_BALANCE_CENTS,
      betCents: null,
    });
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
});

describe("closing the betting window", () => {
  it("locks bets once every seated player has bet or sat out", () => {
    const state = applied(seatedTable([1, 2]), {
      type: "bet",
      seat: 1,
      amountCents: BET_CENTS,
    }).state;

    const { state: next, events } = applied(state, { type: "sitOut", seat: 2 });

    expect(eventTypes(events).slice(0, 2)).toEqual(["satOut", "betsLocked"]);
    expect(next.nextDeadline?.timer).not.toBe("betting");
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

  it("releases a seat on its third missed window, right after the lock", () => {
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

    expect(eventTypes(events)).toEqual([
      "betsLocked",
      "seatReleased",
      "seatReleased",
    ]);
    expect(state.seats).toEqual({});
  });
});

describe("leave before bets lock", () => {
  it("returns the bet and frees the seat", () => {
    const state = applied(seatedTable([1, 2]), {
      type: "bet",
      seat: 2,
      amountCents: BET_CENTS,
    }).state;

    const { state: next, events } = applied(state, { type: "leave", seat: 2 });

    expect(next.seats[2]).toBeUndefined();
    expect(events[0]).toMatchObject({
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
  it("numbers each event one past the last", () => {
    const state = seatedTable([1, 2]);

    const { state: next, events } = applied(
      applied(state, { type: "bet", seat: 1, amountCents: BET_CENTS }).state,
      { type: "sitOut", seat: 2 },
    );

    expect(events.map((event) => event.seq)).toEqual(
      events.map((_event, index) => state.seq + 2 + index),
    );
    expect(next.seq).toBe(events.at(-1)?.seq);
  });
});
