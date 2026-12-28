import { describe, expect, it } from "vitest";

import type { ClientEvent, PublicView } from "@aceface/engine/blackjack";
import {
  CENTS_PER_CREDIT,
  publicView,
  redactEvent,
  viewFor,
} from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import type { ChipDenomination } from "@/lib/chips";
import {
  MAX_PURSE_CHIPS,
  nextPurse,
  nextPurses,
  PURSE_TOP_COLUMNS,
  purseRuns,
  startingPurse,
} from "@/scene/blackjack/pieces/purse";
import type { Purse, PurseRun } from "@/scene/blackjack/pieces/purse";

// Every whole credit to 200,000, the balances the purse's limits are held to.
const EVERY_BALANCE_CENTS = Array.from(
  { length: 200_001 },
  (_, credits) => credits * CENTS_PER_CREDIT,
);
const THOUSAND_CREDITS_CENTS = 100_000;
// 40 million credits, 4,000 of the largest chip.
const HUGE_BALANCE_CENTS = 4_000_000_000;
const NO_FLOW = { out: [], back: [] } as const;

// Math.max spreads its arguments onto the stack, which 200,000 overflows.
function largestOver(values: ReadonlyArray<number>): number {
  return values.reduce((largest, value) => Math.max(largest, value), 0);
}

function centsOf(runs: ReadonlyArray<PurseRun>): number {
  return (
    runs.reduce((sum, run) => sum + run.denomination * run.chips, 0) *
    CENTS_PER_CREDIT
  );
}

function chipsOf(purse: Purse): number {
  return purse.runs.reduce((sum, run) => sum + run.chips, 0);
}

const SEVEN_DENOMINATIONS: ReadonlyArray<ChipDenomination> = [
  1000, 100, 50, 25, 10, 5, 1,
];
/** One chip each of seven values, 1,191 credits, a column past the purse's slots. */
const SEVEN_VALUES: Purse = {
  runs: SEVEN_DENOMINATIONS.map((denomination) => ({ denomination, chips: 1 })),
  places: new Map(),
};

/** A purse of `chips` 1s, in one place, past its size. */
function onesPurse(chips: number): Purse {
  return { runs: [{ denomination: 1, chips }], places: new Map([[1, 5]]) };
}

function creditsOfPurse(purse: Purse): number {
  return centsOf(purse.runs) / CENTS_PER_CREDIT;
}

/** Thirty 10,000s in two columns, its first in the slot right of its top columns. */
const THIRTY_TEN_THOUSANDS: Purse = {
  runs: [{ denomination: 10_000, chips: 30 }],
  places: new Map([[10_000, PURSE_TOP_COLUMNS - 1]]),
};
const THREE_HUNDRED_THOUSAND_CREDITS = 300_000;

/** One chip each of five values and two 10s: six columns, every slot taken. */
const FULL_PURSE: Purse = {
  runs: [
    { denomination: 1000, chips: 1 },
    { denomination: 500, chips: 1 },
    { denomination: 100, chips: 1 },
    { denomination: 50, chips: 1 },
    { denomination: 25, chips: 1 },
    { denomination: 10, chips: 2 },
  ],
  places: new Map<ChipDenomination, number>([
    [1000, 0],
    [500, 1],
    [100, 2],
    [50, 3],
    [25, 4],
    [10, 5],
  ]),
};
const FULL_PURSE_CREDITS = 1695;

/** 49 hundreds in three columns, a 50, a 25 and seven 1s: every slot taken. */
const HUNDREDS_PURSE: Purse = {
  runs: [
    { denomination: 100, chips: 49 },
    { denomination: 50, chips: 1 },
    { denomination: 25, chips: 1 },
    { denomination: 1, chips: 7 },
  ],
  places: new Map<ChipDenomination, number>([
    [100, 2],
    [50, 3],
    [25, 4],
    [1, 5],
  ]),
};
const HUNDREDS_PURSE_CREDITS = 4982;

describe("purseRuns", () => {
  it(`draws at most ${MAX_PURSE_CHIPS} chips to 200,000 credits`, () => {
    const most = largestOver(
      EVERY_BALANCE_CENTS.map((cents) =>
        purseRuns(cents).reduce((total, run) => total + run.chips, 0),
      ),
    );

    expect(most).toBeLessThanOrEqual(MAX_PURSE_CHIPS);
  });

  it("stops at the most chips a purse shows", () => {
    const chips = purseRuns(100_000_000).reduce(
      (total, run) => total + run.chips,
      0,
    );

    expect(chips).toBe(MAX_PURSE_CHIPS);
  });
});

describe("nextPurse", () => {
  it("pays a 1,000 bet with every fifty", () => {
    const purse = startingPurse(THOUSAND_CREDITS_CENTS);

    const after = nextPurse(purse, { out: [1000], back: [] }, 0, false);

    expect(after.runs).toEqual([]);
  });

  it("keeps a 1,000 bet's chip and its winnings as two 1,000s", () => {
    const paid = nextPurse(
      startingPurse(THOUSAND_CREDITS_CENTS),
      { out: [1000], back: [] },
      0,
      false,
    );

    const won = nextPurse(
      paid,
      { out: [], back: [1000, 1000] },
      2 * THOUSAND_CREDITS_CENTS,
      false,
    );

    expect(won.runs).toEqual([{ denomination: 1000, chips: 2 }]);
  });

  it("breaks one chip for change, keeping the change as the fewest chips", () => {
    const purse = startingPurse(THOUSAND_CREDITS_CENTS);

    const after = nextPurse(
      purse,
      { out: [10], back: [] },
      THOUSAND_CREDITS_CENTS - 10 * CENTS_PER_CREDIT,
      false,
    );

    expect(after.runs).toEqual([
      { denomination: 50, chips: 19 },
      { denomination: 25, chips: 1 },
      { denomination: 10, chips: 1 },
      { denomination: 5, chips: 1 },
    ]);
  });

  it("makes change in the fewest values its free columns hold", () => {
    const after = nextPurse(
      THIRTY_TEN_THOUSANDS,
      { out: [1], back: [] },
      (THREE_HUNDRED_THOUSAND_CREDITS - 1) * CENTS_PER_CREDIT,
      false,
    );

    expect(after.runs).toEqual([
      { denomination: 10_000, chips: 29 },
      { denomination: 1000, chips: 9 },
      { denomination: 100, chips: 9 },
      { denomination: 10, chips: 9 },
      { denomination: 1, chips: 9 },
    ]);
  });

  it("makes change for its smallest value too when the change alone can't fit", () => {
    const after = nextPurse(
      FULL_PURSE,
      { out: [5], back: [] },
      (FULL_PURSE_CREDITS - 5) * CENTS_PER_CREDIT,
      false,
    );

    expect(after.runs).toEqual([
      { denomination: 1000, chips: 1 },
      { denomination: 500, chips: 1 },
      { denomination: 100, chips: 1 },
      { denomination: 50, chips: 1 },
      { denomination: 25, chips: 1 },
      { denomination: 5, chips: 3 },
    ]);
  });

  it("keeps its chips when one coming back mid-round has no column", () => {
    const after = nextPurse(
      FULL_PURSE,
      { out: [], back: [5] },
      (FULL_PURSE_CREDITS + 5) * CENTS_PER_CREDIT,
      false,
    );

    expect(after.runs).toEqual(FULL_PURSE.runs);
  });

  it("makes up a chip it had no column for when the round ends", () => {
    const balanceCents = (FULL_PURSE_CREDITS + 5) * CENTS_PER_CREDIT;
    const midRound = nextPurse(
      FULL_PURSE,
      { out: [], back: [5] },
      balanceCents,
      false,
    );

    const after = nextPurse(midRound, NO_FLOW, balanceCents, true);

    expect(creditsOfPurse(after)).toBe(FULL_PURSE_CREDITS + 5);
  });

  it("brings a chip with no column home mid-round as values it holds", () => {
    const after = nextPurse(
      HUNDREDS_PURSE,
      { out: [], back: [5] },
      (HUNDREDS_PURSE_CREDITS + 5) * CENTS_PER_CREDIT,
      false,
    );

    expect(after.runs).toEqual([
      { denomination: 100, chips: 49 },
      { denomination: 50, chips: 1 },
      { denomination: 25, chips: 1 },
      { denomination: 1, chips: 12 },
    ]);
  });

  it("pays what its boxes can't draw into the rack as a bet is made", () => {
    const purse = startingPurse(60_000_000);

    const after = nextPurse(
      purse,
      { out: Array.from({ length: 40 }, () => 10_000 as const), back: [] },
      10_000_000,
      false,
    );

    expect(creditsOfPurse(after)).toBe(100_000);
  });

  it("keeps every credit of 1,998 when it colours up", () => {
    const after = nextPurse(onesPurse(1998), NO_FLOW, 199_800, true);

    expect(creditsOfPurse(after)).toBe(1998);
  });

  it("leaves a half-credit alone until the round ends", () => {
    const purse = startingPurse(THOUSAND_CREDITS_CENTS);

    const after = nextPurse(purse, { out: [1, 1], back: [] }, 99_750, false);

    expect(centsOf(after.runs)).toBe(99_800);
  });

  it("trims to its balance's whole credits when the round ends", () => {
    const purse = startingPurse(THOUSAND_CREDITS_CENTS);

    const after = nextPurse(purse, { out: [1, 1], back: [] }, 99_750, true);

    expect(centsOf(after.runs)).toBe(99_700);
  });

  it(`colours up past ${MAX_PURSE_CHIPS} chips when asked`, () => {
    const after = nextPurse(onesPurse(80), NO_FLOW, 8000, true);

    expect(chipsOf(after)).toBeLessThanOrEqual(MAX_PURSE_CHIPS);
  });

  it("keeps its credits when it colours up", () => {
    const after = nextPurse(onesPurse(80), NO_FLOW, 8000, true);

    expect(centsOf(after.runs)).toBe(8000);
  });

  it("keeps every credit when seven values colour up", () => {
    const after = nextPurse(SEVEN_VALUES, NO_FLOW, 119_100, true);

    expect(centsOf(after.runs)).toBe(119_100);
  });

  it("makes up a shortfall from the rack when the round ends", () => {
    const purse = startingPurse(THOUSAND_CREDITS_CENTS);

    const after = nextPurse(purse, NO_FLOW, 101_400, true);

    expect(centsOf(after.runs)).toBe(101_400);
  });

  it(`holds no more than ${MAX_PURSE_CHIPS} chips of a balance too big to draw`, () => {
    const after = nextPurse(
      startingPurse(HUGE_BALANCE_CENTS),
      { out: [1], back: [] },
      HUGE_BALANCE_CENTS - CENTS_PER_CREDIT,
      true,
    );

    expect(chipsOf(after)).toBeLessThanOrEqual(MAX_PURSE_CHIPS);
  });
});

const CREDIT_CENTS = 100_000;
const THREE_HUNDRED_CREDITS_CENTS = 30_000;

/** Seats 1 and 2 with 300 credits each, after a credit to seat 1. */
function creditedTable(): { view: PublicView; event: ClientEvent } {
  const state = seatedTable([1, 2], {
    balanceCents: THREE_HUNDRED_CREDITS_CENTS,
  });
  const step = applied(state, {
    type: "credit",
    seat: 1,
    amountCents: CREDIT_CENTS,
  });
  const event = step.events.map(redactEvent).at(0);
  if (event === undefined) {
    throw new Error("A credit sends an event");
  }
  return { view: publicView(viewFor(step.state, [1])), event };
}

describe("nextPurses after a credit", () => {
  const HELD = onesPurse(300);

  it("breaks the credited seat's balance as a starting purse", () => {
    const { view, event } = creditedTable();
    const purses = new Map([
      [1, HELD],
      [2, HELD],
    ] as const);

    const after = nextPurses(purses, new Map(), view, event);

    expect(after.get(1)).toEqual(
      startingPurse(THREE_HUNDRED_CREDITS_CENTS + CREDIT_CENTS),
    );
  });

  it("keeps another seat's purse", () => {
    const { view, event } = creditedTable();
    const purses = new Map([
      [1, HELD],
      [2, HELD],
    ] as const);

    const after = nextPurses(purses, new Map(), view, event);

    expect(after.get(2)).toEqual(
      nextPurse(HELD, NO_FLOW, THREE_HUNDRED_CREDITS_CENTS, false),
    );
  });
});
