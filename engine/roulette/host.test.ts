import { describe, expect, it } from "vitest";

import {
  canTakeMarker,
  isLate,
  roundResult,
  sitRejection,
  walletChange,
  withTimeLimits,
} from "./host.ts";
import type { PlayerAction } from "./intents.ts";
import { createTableRules, DEFAULT_TABLE_RULES } from "./rules.ts";
import type { TableState } from "./state.ts";
import {
  after,
  applied,
  landingOn,
  seatedTable,
  START_BALANCE_CENTS,
  timedOut,
} from "./testing/tables.ts";

const RED = { red: 1000 };
const ON_BLACK = { randomInt: landingOn("2") };
const MIN_BET_CENTS = DEFAULT_TABLE_RULES.minBetCents;

const betting = after(seatedTable([1, 2]), [
  { type: "setBets", seat: 1, bets: RED },
]);
const spun = timedOut(betting, ON_BLACK);

function changes({ events }: Pick<typeof spun, "events">) {
  return events.map(walletChange).filter((change) => change !== null);
}

function resultOf({ events }: Pick<typeof spun, "events">) {
  return events.map(roundResult).find((result) => result !== null);
}

describe("isLate", () => {
  const WINDOW_ACTIONS: ReadonlyArray<PlayerAction> = [
    { type: "setBets", bets: RED },
    { type: "ready" },
  ];

  it.each(WINDOW_ACTIONS)("refuses a $type from before the lock", (action) => {
    expect(isLate(spun.state, action, betting.seq)).toBe(true);
  });

  it.each(WINDOW_ACTIONS)("takes a $type from after the spin", (action) => {
    expect(isLate(spun.state, action, spun.state.seq)).toBe(false);
  });

  it.each(WINDOW_ACTIONS)("takes a $type at a new table", (action) => {
    expect(isLate(betting, action, 0)).toBe(false);
  });

  it("refuses bets from before a window closed with none", () => {
    const cleared = after(betting, [{ type: "setBets", seat: 1, bets: {} }]);
    const { state } = timedOut(cleared);

    expect(isLate(state, { type: "setBets", bets: RED }, cleared.seq)).toBe(
      true,
    );
  });

  it("always takes a leave", () => {
    expect(isLate(spun.state, { type: "leave" }, 0)).toBe(false);
  });
});

describe("sitRejection", () => {
  it.each([
    ["a second seat", [1], START_BALANCE_CENTS, "seatLimit"],
    ["a wallet under the minimum", [], MIN_BET_CENTS - 1, "balanceTooLow"],
    ["nothing at the minimum", [], MIN_BET_CENTS, null],
  ] as const)("refuses %s", (_, heldSeats, walletCents, reason) => {
    expect(sitRejection(DEFAULT_TABLE_RULES, heldSeats, walletCents)).toBe(
      reason,
    );
  });
});

describe("walletChange", () => {
  it("takes a join's balance from the wallet", () => {
    const joined = applied(betting, {
      type: "join",
      seat: 3,
      balanceCents: 500,
    });

    expect(changes(joined)).toEqual([{ kind: "buyIn", seat: 3, cents: -500 }]);
  });

  it("pays out a leave with its open bets", () => {
    expect(changes(applied(betting, { type: "leave", seat: 1 }))).toEqual([
      { kind: "cashOut", seat: 1, cents: START_BALANCE_CENTS },
    ]);
  });

  it("pays out every seat an idle table releases", () => {
    expect(changes(timedOut(spun.state))).toEqual([
      { kind: "cashOut", seat: 1, cents: START_BALANCE_CENTS - 1000 },
      { kind: "cashOut", seat: 2, cents: START_BALANCE_CENTS },
    ]);
  });

  it("leaves a spin's money at the table", () => {
    expect(changes(spun)).toEqual([]);
  });
});

describe("roundResult", () => {
  it("gives what each seat bet and what it came to", () => {
    const state = after(betting, [
      { type: "setBets", seat: 2, bets: { black: 1000, "17": 500 } },
    ]);

    const result = resultOf(timedOut(state, ON_BLACK));

    expect(result?.seats).toEqual([
      { seat: 1, wageredCents: 1000, netCents: -1000 },
      { seat: 2, wageredCents: 1500, netCents: 500 },
    ]);
  });

  it.each(["17", "00"] as const)(
    "gives the pocket %s as the outcome",
    (pocket) => {
      const result = resultOf(
        timedOut(betting, { randomInt: landingOn(pocket) }),
      );

      expect(result?.outcome).toBe(pocket);
    },
  );

  it("has no hands or shoe", () => {
    expect(resultOf(spun)).toMatchObject({ hands: [], shoe: null });
  });
});

describe("canTakeMarker", () => {
  const short = seatedTable([1], { balanceCents: MIN_BET_CENTS });

  it("lends to a seat under the minimum", () => {
    const broke = seatedTable([1], { balanceCents: MIN_BET_CENTS - 1 });

    expect(canTakeMarker(broke, 1)).toBe(true);
  });

  it("lends nothing to a seat that can bet", () => {
    expect(canTakeMarker(short, 1)).toBe(false);
  });

  it("lends nothing to a seat with its last credits down", () => {
    const allIn = after(short, [
      { type: "setBets", seat: 1, bets: { red: MIN_BET_CENTS } },
    ]);

    expect(canTakeMarker(allIn, 1)).toBe(false);
  });

  it("lends nothing to an empty seat", () => {
    expect(canTakeMarker(short, 2)).toBe(false);
  });
});

describe("withTimeLimits", () => {
  it("takes only the window from the config", () => {
    const config = createTableRules({
      minBetCents: 500,
      bettingWindowMs: 45_000,
    });

    expect(withTimeLimits(betting, config)).toEqual({
      ...betting,
      rules: { ...betting.rules, bettingWindowMs: 45_000 },
    });
  });

  it("fills in a rule the table was stored without", () => {
    const storedJson = JSON.stringify({
      ...betting,
      rules: { ...betting.rules, minBetCents: undefined },
    });
    const stored: TableState = JSON.parse(storedJson);

    const { rules } = withTimeLimits(
      stored,
      createTableRules({ minBetCents: 500 }),
    );

    expect(rules.minBetCents).toBe(500);
  });
});

describe("a table stored mid-window", () => {
  it("plays on the same", () => {
    const storedJson = JSON.stringify(betting);
    const stored: TableState = JSON.parse(storedJson);

    expect(timedOut(stored, ON_BLACK)).toEqual(spun);
  });
});
