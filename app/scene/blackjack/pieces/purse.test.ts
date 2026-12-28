import { describe, expect, it } from "vitest";

import type { ClientEvent, PublicView } from "@aceface/engine/blackjack";
import {
  CENTS_PER_CREDIT,
  DEFAULT_TABLE_RULES,
  publicView,
  redactEvent,
  viewFor,
} from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import { CHIP_DENOMINATIONS } from "@/lib/chips";
import type { ChipDenomination } from "@/lib/chips";
import {
  MAX_PURSE_CHIPS,
  MAX_PURSE_COLUMN,
  nextPurse,
  nextPurses,
  PURSE_DENOMINATIONS,
  PURSE_SLOTS,
  PURSE_TOP_COLUMNS,
  PURSE_TOP_MIN,
  purseRuns,
  startingPurse,
} from "@/scene/blackjack/pieces/purse";
import type { Purse, PurseRun } from "@/scene/blackjack/pieces/purse";

import { STARTING_GRANT_CENTS } from "../../../../apiContract.ts";

// Every whole credit to 200,000, the balances the purse's limits are held to.
const EVERY_BALANCE_CENTS = Array.from(
  { length: 200_001 },
  (_, credits) => credits * CENTS_PER_CREDIT,
);
const MAX_PURSE_COLUMNS = 6;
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

function columnsOf(purse: Purse): number {
  return purse.runs.reduce(
    (sum, run) => sum + Math.ceil(run.chips / MAX_PURSE_COLUMN),
    0,
  );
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
  it("breaks the credits largest first", () => {
    expect(purseRuns(98_800)).toEqual([
      { denomination: 50, chips: 19 },
      { denomination: 25, chips: 1 },
      { denomination: 10, chips: 1 },
    ]);
  });

  it.each(CHIP_DENOMINATIONS.filter((value) => value > 1))(
    "tops the purse with %s from twelve of it",
    (denomination) => {
      const balanceCents = denomination * PURSE_TOP_MIN * CENTS_PER_CREDIT;

      expect(purseRuns(balanceCents)[0]?.denomination).toBe(denomination);
    },
  );

  it.each(CHIP_DENOMINATIONS.filter((value) => value > 1))(
    "tops the purse with less than %s a credit short of twelve of it",
    (denomination) => {
      const balanceCents =
        (denomination * PURSE_TOP_MIN - 1) * CENTS_PER_CREDIT;

      expect(purseRuns(balanceCents)[0]?.denomination).toBeLessThan(
        denomination,
      );
    },
  );

  it("keeps the starting balance's top through its smallest bet", () => {
    const after = STARTING_GRANT_CENTS - DEFAULT_TABLE_RULES.minBetCents;

    expect(purseRuns(after)[0]?.denomination).toBe(
      purseRuns(STARTING_GRANT_CENTS)[0]?.denomination,
    );
  });

  it("shows the starting balance as twenty fifties", () => {
    expect(purseRuns(STARTING_GRANT_CENTS)).toEqual([
      { denomination: 50, chips: 20 },
    ]);
  });

  it(`draws at most ${PURSE_DENOMINATIONS} denominations to 200,000 credits`, () => {
    const widest = largestOver(
      EVERY_BALANCE_CENTS.map((cents) => purseRuns(cents).length),
    );

    expect(widest).toBeLessThanOrEqual(PURSE_DENOMINATIONS);
  });

  it(`draws at most ${MAX_PURSE_CHIPS} chips to 200,000 credits`, () => {
    const most = largestOver(
      EVERY_BALANCE_CENTS.map((cents) =>
        purseRuns(cents).reduce((total, run) => total + run.chips, 0),
      ),
    );

    expect(most).toBeLessThanOrEqual(MAX_PURSE_CHIPS);
  });

  it("stands in at most six columns to 200,000 credits", () => {
    const most = largestOver(
      EVERY_BALANCE_CENTS.map((cents) =>
        purseRuns(cents).reduce(
          (total, run) => total + Math.ceil(run.chips / MAX_PURSE_COLUMN),
          0,
        ),
      ),
    );

    expect(most).toBeLessThanOrEqual(MAX_PURSE_COLUMNS);
  });

  it("stops at the most chips a purse shows", () => {
    const chips = purseRuns(100_000_000).reduce(
      (total, run) => total + run.chips,
      0,
    );

    expect(chips).toBe(MAX_PURSE_CHIPS);
  });
});

describe("startingPurse", () => {
  it("breaks 1,000 credits into 20 fifties", () => {
    expect(startingPurse(THOUSAND_CREDITS_CENTS).runs).toEqual([
      { denomination: 50, chips: 20 },
    ]);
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

  it("pays a bet with the purse's own chip of its value", () => {
    const purse = nextPurse(
      startingPurse(THOUSAND_CREDITS_CENTS),
      { out: [], back: [25] },
      THOUSAND_CREDITS_CENTS + 25 * CENTS_PER_CREDIT,
      false,
    );

    const after = nextPurse(
      purse,
      { out: [25], back: [] },
      THOUSAND_CREDITS_CENTS,
      false,
    );

    expect(after.runs).toEqual([{ denomination: 50, chips: 20 }]);
  });

  it("pays a 30 bet with three 10s rather than breaking one", () => {
    const purse: Purse = {
      runs: [
        { denomination: 25, chips: 1 },
        { denomination: 10, chips: 3 },
      ],
      places: new Map([
        [25, 0],
        [10, 1],
      ]),
    };

    const after = nextPurse(
      purse,
      { out: [25, 5], back: [] },
      25 * CENTS_PER_CREDIT,
      false,
    );

    expect(after.runs).toEqual([{ denomination: 25, chips: 1 }]);
  });

  it("pays a 40 bet with four 10s rather than breaking one", () => {
    const purse: Purse = {
      runs: [
        { denomination: 50, chips: 1 },
        { denomination: 25, chips: 1 },
        { denomination: 10, chips: 4 },
      ],
      places: new Map([
        [50, 0],
        [25, 1],
        [10, 2],
      ]),
    };

    const after = nextPurse(
      purse,
      { out: [25, 10, 5], back: [] },
      75 * CENTS_PER_CREDIT,
      false,
    );

    expect(after.runs).toEqual([
      { denomination: 50, chips: 1 },
      { denomination: 25, chips: 1 },
    ]);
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

  it(`stands chips coming back in no more than its ${PURSE_SLOTS} columns`, () => {
    const after = nextPurse(
      FULL_PURSE,
      { out: [], back: [5] },
      (FULL_PURSE_CREDITS + 5) * CENTS_PER_CREDIT,
      false,
    );

    expect(columnsOf(after)).toBeLessThanOrEqual(PURSE_SLOTS);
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

  it(`colours 1,998 credits up within its ${PURSE_SLOTS} columns`, () => {
    const after = nextPurse(onesPurse(1998), NO_FLOW, 199_800, true);

    expect(columnsOf(after)).toBeLessThanOrEqual(PURSE_SLOTS);
  });

  it("keeps every credit of 1,998 when it colours up", () => {
    const after = nextPurse(onesPurse(1998), NO_FLOW, 199_800, true);

    expect(creditsOfPurse(after)).toBe(1998);
  });

  it(`keeps a colour up within ${MAX_PURSE_CHIPS} chips when the fewest values need more`, () => {
    const purse: Purse = {
      runs: [
        { denomination: 10_000, chips: 46 },
        { denomination: 100, chips: 13 },
        { denomination: 25, chips: 4 },
        { denomination: 5, chips: 1 },
        { denomination: 1, chips: 6 },
      ],
      places: new Map(),
    };

    const after = nextPurse(purse, NO_FLOW, 46_141_100, true);

    // Eleven 1s stand in a column fewer, but come to 71 chips in all.
    expect(after.runs).toEqual([
      { denomination: 10_000, chips: 46 },
      { denomination: 100, chips: 14 },
      { denomination: 10, chips: 1 },
      { denomination: 1, chips: 1 },
    ]);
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

  it("trades only its smallest values when it colours up", () => {
    const purse: Purse = {
      runs: [
        { denomination: 1000, chips: 2 },
        { denomination: 1, chips: 75 },
      ],
      places: new Map([
        [1000, 2],
        [1, 5],
      ]),
    };

    const after = nextPurse(purse, NO_FLOW, 207_500, true);

    expect(after.runs[0]).toEqual({ denomination: 1000, chips: 2 });
  });

  it("keeps its 1,000 chip when seven values colour up", () => {
    const after = nextPurse(SEVEN_VALUES, NO_FLOW, 119_100, true);

    expect(after.runs[0]).toEqual({ denomination: 1000, chips: 1 });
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

  it("pays a bet with a chip coming back rather than breaking one", () => {
    const purse: Purse = {
      runs: [{ denomination: 25, chips: 1 }],
      places: new Map([[25, PURSE_TOP_COLUMNS - 1]]),
    };

    const after = nextPurse(purse, { out: [5], back: [5] }, 2500, false);

    expect(after.runs).toEqual(purse.runs);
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

  it(`stands a balance too big to draw in its ${PURSE_SLOTS} places`, () => {
    const after = nextPurse(
      startingPurse(HUGE_BALANCE_CENTS),
      { out: [1], back: [] },
      HUGE_BALANCE_CENTS - CENTS_PER_CREDIT,
      true,
    );

    expect(columnsOf(after)).toBeLessThanOrEqual(PURSE_SLOTS);
  });

  it("lays its columns out again when it colours up", () => {
    const purse: Purse = {
      runs: [
        { denomination: 50, chips: 1 },
        { denomination: 1, chips: 80 },
      ],
      places: new Map([
        [50, PURSE_TOP_COLUMNS],
        [1, PURSE_TOP_COLUMNS + 1],
      ]),
    };

    const after = nextPurse(purse, NO_FLOW, 13_000, true);

    expect(after.places.get(50)).toBe(PURSE_TOP_COLUMNS - 1);
  });

  it("leaves a purse past its size alone until asked to colour up", () => {
    const after = nextPurse(onesPurse(80), NO_FLOW, 8000, false);

    expect(chipsOf(after)).toBe(80);
  });

  it("keeps a value's place when another value arrives", () => {
    const purse = startingPurse(THOUSAND_CREDITS_CENTS);

    const after = nextPurse(
      purse,
      { out: [], back: [100] },
      THOUSAND_CREDITS_CENTS + 100 * CENTS_PER_CREDIT,
      false,
    );

    expect(after.places.get(50)).toBe(purse.places.get(50));
  });

  it("puts a new largest value in the place left of the largest", () => {
    const purse = startingPurse(THOUSAND_CREDITS_CENTS);

    const after = nextPurse(
      purse,
      { out: [], back: [100] },
      THOUSAND_CREDITS_CENTS + 100 * CENTS_PER_CREDIT,
      false,
    );

    expect(after.places.get(100)).toBe((purse.places.get(50) ?? 0) - 1);
  });

  it("lays its columns out again when a value no longer fits its place", () => {
    const purse: Purse = {
      runs: [
        { denomination: 100, chips: MAX_PURSE_COLUMN },
        { denomination: 50, chips: 1 },
      ],
      places: new Map([
        [100, 0],
        [50, 1],
      ]),
    };

    const after = nextPurse(
      purse,
      { out: [], back: [100] },
      2150 * CENTS_PER_CREDIT,
      false,
    );

    // The 100s' second column would stand left of the purse's first slot.
    expect(after.places).toEqual(
      new Map([
        [100, PURSE_TOP_COLUMNS - 1],
        [50, PURSE_TOP_COLUMNS],
      ]),
    );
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
