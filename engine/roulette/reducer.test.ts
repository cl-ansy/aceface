import { describe, expect, it, vi } from "vitest";

import type { TableIntent } from "./intents.ts";
import { reduce } from "./reducer.ts";
import { IDLE_TABLE_MS, SPIN_MS } from "./rules.ts";
import type { SeatNumber, TableRules } from "./rules.ts";
import { MAX_PAST_POCKETS } from "./state.ts";
import type { Bets, TableState } from "./state.ts";
import {
  after,
  applied,
  landingOn,
  seatedTable,
  START_BALANCE_CENTS,
  timedOut,
} from "./testing/tables.ts";
import { POCKETS } from "./wheel.ts";
import type { Pocket } from "./wheel.ts";

const NOW = 1000;
const WINDOW_MS = 20_000;
const STALE_DEADLINE_ID = -1;
const RED: Bets = { red: 1000 };
const ON_BLACK = { randomInt: landingOn("2") };

function setBets(seat: SeatNumber, bets: Bets): TableIntent {
  return { type: "setBets", seat, bets };
}

function ready(seat: SeatNumber): TableIntent {
  return { type: "ready", seat };
}

function leave(seat: SeatNumber): TableIntent {
  return { type: "leave", seat };
}

/** Seats with an open window, in which only seat 1 has bet. */
function betting(
  seats: ReadonlyArray<SeatNumber> = [1],
  rules: Partial<TableRules> = {},
): TableState {
  return after(seatedTable(seats, { rules }), [setBets(1, RED)]);
}

/** Plays a spin that only seat 1 bets on. */
function missedOnce(state: TableState) {
  return timedOut(after(state, [setBets(1, RED)]), ON_BLACK);
}

/** Plays a spin that lands in this pocket. */
function spunTo(state: TableState, pocket: Pocket): TableState {
  return timedOut(after(state, [setBets(1, RED)]), {
    randomInt: landingOn(pocket),
  }).state;
}

function refusal(state: TableState, intent: TableIntent): string | null {
  const result = reduce(state, intent, NOW, landingOn("0"));
  return result.kind === "rejected" ? result.reason : null;
}

function types(events: ReadonlyArray<{ readonly type: string }>) {
  return events.map(({ type }) => type);
}

describe("setting bets", () => {
  it("opens the window with the first bet", () => {
    const table = seatedTable([1, 2], {
      rules: { bettingWindowMs: WINDOW_MS },
    });

    const { state } = applied(table, setBets(1, RED), { now: NOW });

    expect(state).toMatchObject({
      phase: "betting",
      nextDeadline: { timer: "betting", at: NOW + WINDOW_MS },
    });
  });

  it("leaves the window's end alone after the first", () => {
    const state = betting([1, 2]);

    const { state: next } = applied(state, setBets(2, RED), { now: NOW });

    expect(next.nextDeadline).toEqual(state.nextDeadline);
  });

  it("takes every stake out of the balance", () => {
    const { state } = applied(
      seatedTable([1]),
      setBets(1, { "17": 1000, "17-18": 500 }),
    );

    expect(state.seats[1]?.balanceCents).toBe(START_BALANCE_CENTS - 1500);
  });

  it("gives back what a changed layout drops", () => {
    const state = after(seatedTable([1]), [
      setBets(1, { red: 5000, "17": 1000 }),
      setBets(1, { "17": 2000 }),
    ]);

    expect(state.seats[1]).toMatchObject({
      balanceCents: START_BALANCE_CENTS - 2000,
      bets: { "17": 2000 },
    });
  });

  it("clears the seat with an empty layout", () => {
    const { state } = applied(betting(), setBets(1, {}));

    expect(state.seats[1]).toMatchObject({
      balanceCents: START_BALANCE_CENTS,
      bets: {},
    });
  });

  it("counts what's already down toward the balance", () => {
    const all = { red: START_BALANCE_CENTS };
    const state = after(seatedTable([1]), [setBets(1, all)]);

    expect(refusal(state, setBets(1, { black: START_BALANCE_CENTS }))).toBe(
      null,
    );
  });

  it("changes nothing when the layout is over the balance", () => {
    const state = betting();

    const result = reduce(
      state,
      setBets(1, { "17": START_BALANCE_CENTS, red: 1000 }),
      NOW,
      landingOn("0"),
    );

    expect(result).toEqual({
      kind: "rejected",
      reason: "insufficientBalance",
    });
  });

  it("takes back the seat's ready", () => {
    const state = after(betting([1, 2]), [
      ready(1),
      setBets(1, { black: 500 }),
    ]);

    expect(state.seats[1]?.isReady).toBe(false);
  });

  it("counts a window opened during the spin from the ball's landing", () => {
    const { state } = applied(
      betting([1], { bettingWindowMs: WINDOW_MS }),
      ready(1),
      {
        now: NOW,
        ...ON_BLACK,
      },
    );

    const { state: next } = applied(state, setBets(1, RED), { now: NOW + 1 });

    expect(next.nextDeadline?.at).toBe(NOW + SPIN_MS + WINDOW_MS);
  });
});

describe("refusals", () => {
  const LIMITS = { minBetCents: 500, maxBetCents: 2000 };

  it.each([
    ["bets from an empty seat", setBets(2, RED), "notSeated"],
    ["a ready from an empty seat", ready(2), "notSeated"],
    ["a leave from an empty seat", leave(2), "notSeated"],
    [
      "a credit to an empty seat",
      { type: "credit", seat: 2, amountCents: 100 },
      "notSeated",
    ],
    [
      "a join in a taken seat",
      { type: "join", seat: 1, balanceCents: 100 },
      "seatTaken",
    ],
    ["a clear with nothing down", setBets(1, {}), "notAllowed"],
    ["a ready with no bets on the table", ready(1), "notAllowed"],
    ["a bet under the minimum", setBets(1, { red: 400 }), "betOutOfRange"],
    ["a bet over the maximum", setBets(1, { red: 2100 }), "betOutOfRange"],
    ["a bet of part of a credit", setBets(1, { red: 550 }), "betOutOfRange"],
    ["a bet below zero", setBets(1, { red: -500 }), "betOutOfRange"],
    [
      "one bad amount among good ones",
      setBets(1, { red: 500, black: 0 }),
      "betOutOfRange",
    ],
  ] satisfies ReadonlyArray<[string, TableIntent, string]>)(
    "cover %s",
    (_, intent, reason) => {
      expect(refusal(seatedTable([1], { rules: LIMITS }), intent)).toBe(reason);
    },
  );

  it("cover a second ready", () => {
    const state = after(betting([1, 2]), [ready(1)]);

    expect(refusal(state, ready(1))).toBe("notAllowed");
  });
});

describe("being ready", () => {
  it("spins at once for a player alone", () => {
    const { events } = applied(betting(), ready(1), ON_BLACK);

    expect(types(events)).toEqual([
      "seatReady",
      "betsLocked",
      "numberDrawn",
      "betsSettled",
      "roundEnded",
    ]);
  });

  it("waits for everyone", () => {
    const { state } = applied(betting([1, 2]), ready(1));

    expect(state.phase).toBe("betting");
  });

  it("lets a player without a bet skip the spin", () => {
    const state = after(betting([1, 2]), [ready(2)]);

    const { events } = applied(state, ready(1), ON_BLACK);

    expect(types(events)).toContain("numberDrawn");
  });

  it("spins when a leave has everyone left ready", () => {
    const state = after(betting([1, 2]), [ready(1)]);

    const { events } = applied(state, leave(2), ON_BLACK);

    expect(types(events)).toContain("numberDrawn");
  });

  it("doesn't spin when the only bet leaves", () => {
    const state = after(betting([1, 2]), [ready(2)]);

    const { events } = applied(state, leave(1));

    expect(types(events)).toEqual(["seatLeft"]);
  });
});

describe("a spin", () => {
  it("pays the winning bets and keeps the losing ones", () => {
    const state = after(seatedTable([1]), [
      setBets(1, { "17": 1000, "17-18": 1000, red: 1000 }),
    ]);

    const { events } = timedOut(state, { randomInt: landingOn("17") });

    // 17 is black: 35,000 on the number and 17,000 on the split, less 1,000.
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "betsSettled",
        netCents: 51_000,
        creditCents: 54_000,
        balanceCents: START_BALANCE_CENTS + 51_000,
      }),
    );
  });

  it("settles the seats that bet in seat order", () => {
    const state = after(seatedTable([3, 1, 2]), [
      setBets(3, { black: 1000 }),
      setBets(1, RED),
    ]);

    const { state: next } = timedOut(state, ON_BLACK);

    expect(next.lastRound).toEqual({
      pocket: "2",
      seats: [
        { seat: 1, bets: RED, netCents: -1000 },
        { seat: 3, bets: { black: 1000 }, netCents: 1000 },
      ],
    });
  });

  it("clears the layout and keeps it to bet again", () => {
    const { state } = timedOut(betting(), ON_BLACK);

    expect(state.seats[1]).toMatchObject({ bets: {}, lastBets: RED });
  });

  it("goes back to waiting for a first bet", () => {
    const { state } = applied(betting(), ready(1), { now: NOW, ...ON_BLACK });

    expect(state).toMatchObject({
      phase: "waiting",
      nextDeadline: { timer: "idle", at: NOW + IDLE_TABLE_MS },
    });
  });

  it("keeps the last bets of a player who skips one", () => {
    const { state } = timedOut(betting([1, 2]), ON_BLACK);

    const { state: next } = timedOut(after(state, [setBets(2, RED)]), ON_BLACK);

    expect(next.seats[1]?.lastBets).toEqual(RED);
  });

  it("puts its number ahead of the ones before", () => {
    const state = spunTo(spunTo(seatedTable([1]), "17"), "00");

    expect(state.pastPockets).toEqual(["00", "17"]);
  });

  it("drops the oldest number once the list is full", () => {
    const full: TableState = {
      ...seatedTable([1]),
      pastPockets: [
        ...Array.from({ length: MAX_PAST_POCKETS - 1 }, () => "5" as const),
        "17",
      ],
    };

    expect(spunTo(full, "00").pastPockets).toEqual([
      "00",
      ...full.pastPockets.slice(0, -1),
    ]);
  });

  it("draws once, from every pocket", () => {
    const randomInt = vi.fn(landingOn("2"));

    timedOut(betting(), { randomInt });

    expect(randomInt.mock.calls).toEqual([[POCKETS.length]]);
  });

  it("draws nothing before the bets lock", () => {
    const randomInt = vi.fn(landingOn("2"));
    const intents: ReadonlyArray<TableIntent> = [
      setBets(1, RED),
      setBets(2, RED),
      ready(1),
    ];

    intents.reduce(
      (state, intent) => applied(state, intent, { randomInt }).state,
      seatedTable([1, 2]),
    );

    expect(randomInt).not.toHaveBeenCalled();
  });
});

describe("a window that ends with no bets", () => {
  const cleared = after(betting(), [setBets(1, {})]);

  it("locks without a draw", () => {
    expect(types(timedOut(cleared).events)).toEqual(["betsLocked"]);
  });

  it("keeps the last round", () => {
    const { state } = timedOut(betting(), ON_BLACK);
    const empty = after(state, [setBets(1, RED), setBets(1, {})]);

    expect(timedOut(empty).state.lastRound).toEqual(state.lastRound);
  });

  it("adds no past number", () => {
    const { state } = timedOut(betting(), ON_BLACK);
    const empty = after(state, [setBets(1, RED), setBets(1, {})]);

    expect(timedOut(empty).state.pastPockets).toEqual(["2"]);
  });
});

describe("leaving", () => {
  it("takes the stakes along", () => {
    const { events } = applied(betting(), leave(1));

    expect(events).toMatchObject([
      { type: "seatLeft", seat: 1, balanceCents: START_BALANCE_CENTS },
    ]);
  });

  it("stops the timer once nobody's left", () => {
    const { state } = applied(betting(), leave(1));

    expect(state).toMatchObject({ phase: "waiting", nextDeadline: null });
  });
});

describe("missed windows", () => {
  const missedTwice = missedOnce(missedOnce(seatedTable([1, 2])).state).state;

  it("release the seat at the third", () => {
    const { events } = missedOnce(missedTwice);

    expect(events).toContainEqual(
      expect.objectContaining({
        type: "seatReleased",
        seat: 2,
        balanceCents: START_BALANCE_CENTS,
      }),
    );
  });

  it("start over with a bet", () => {
    const { state } = missedOnce(after(missedTwice, [setBets(2, RED)]));

    expect(missedOnce(state).state.seats[2]?.missedWindows).toBe(1);
  });
});

describe("the timers", () => {
  it("release every seat of a table nobody bets at", () => {
    const { state } = timedOut(seatedTable([1, 2]));

    expect(state).toMatchObject({ seats: {}, nextDeadline: null });
  });

  it("return the same state when stale", () => {
    const state = betting();

    const result = applied(state, {
      type: "timerExpired",
      deadlineId: STALE_DEADLINE_ID,
    });

    expect(result.state).toBe(state);
  });
});

describe("a credit", () => {
  it("adds to the balance", () => {
    const { state } = applied(seatedTable([1]), {
      type: "credit",
      seat: 1,
      amountCents: 500,
    });

    expect(state.seats[1]?.balanceCents).toBe(START_BALANCE_CENTS + 500);
  });
});
