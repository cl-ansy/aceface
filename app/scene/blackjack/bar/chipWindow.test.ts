import { describe, expect, it } from "vitest";

import {
  chipsBeyond,
  chipWindow,
  heldChipWindow,
} from "@/scene/blackjack/bar/chipWindow";

const ANY_BET = { minBetCents: 100, maxBetCents: null };
const THOUSAND_CREDITS_CENTS = 100_000;
const FOUR_HUNDRED_CREDITS_CENTS = 40_000;
const SIX_THOUSAND_CREDITS_CENTS = 600_000;
const FIFTY_THOUSAND_CREDITS_CENTS = 5_000_000;
const SIXTY_CREDITS_CENTS = 6000;
const THIRTY_CREDITS_CENTS = 3000;
const TWENTY_CREDITS_CENTS = 2000;

describe("chipWindow when you sit down", () => {
  it("shows 1K down to 25 at 1,000 credits", () => {
    const { values } = chipWindow(ANY_BET, THOUSAND_CREDITS_CENTS, null, true);

    expect(values).toEqual([25, 50, 100, 500, 1000]);
  });

  it("shows 10K down to 100 at 50,000 credits", () => {
    const { values } = chipWindow(
      ANY_BET,
      FIFTY_THOUSAND_CREDITS_CENTS,
      null,
      true,
    );

    expect(values).toEqual([100, 500, 1000, 5000, 10_000]);
  });

  it("shows the five smallest values at 30 credits", () => {
    const { values } = chipWindow(ANY_BET, THIRTY_CREDITS_CENTS, null, true);

    expect(values).toEqual([1, 5, 10, 25, 50]);
  });

  it("shows the five smallest values with nothing to bet", () => {
    const { values } = chipWindow(ANY_BET, 0, null, true);

    expect(values).toEqual([1, 5, 10, 25, 50]);
  });

  it("leaves off values under the table's minimum", () => {
    const { values } = chipWindow(
      { minBetCents: 1000, maxBetCents: null },
      THIRTY_CREDITS_CENTS,
      null,
      true,
    );

    expect(values).toEqual([10, 25, 50, 100, 500]);
  });

  it("leaves off values over the table's maximum", () => {
    const { values } = chipWindow(
      { minBetCents: 100, maxBetCents: 10_000 },
      FIFTY_THOUSAND_CREDITS_CENTS,
      null,
      true,
    );

    expect(values).toEqual([5, 10, 25, 50, 100]);
  });

  it("shows only the values the table allows when that's fewer than five", () => {
    const { values } = chipWindow(
      { minBetCents: 50_000, maxBetCents: 100_000 },
      FIFTY_THOUSAND_CREDITS_CENTS,
      null,
      true,
    );

    expect(values).toEqual([500, 1000]);
  });
});

describe("chipWindow after you sit down", () => {
  it("holds its place across a win that takes the balance past it", () => {
    const { top } = chipWindow(ANY_BET, THOUSAND_CREDITS_CENTS, null, true);

    const { values } = chipWindow(
      ANY_BET,
      SIX_THOUSAND_CREDITS_CENTS,
      top,
      true,
    );

    expect(values).toEqual([25, 50, 100, 500, 1000]);
  });

  it("holds its place across a loss that leaves its top unaffordable", () => {
    const { top } = chipWindow(ANY_BET, THOUSAND_CREDITS_CENTS, null, true);

    const { values } = chipWindow(
      ANY_BET,
      FOUR_HUNDRED_CREDITS_CENTS,
      top,
      true,
    );

    expect(values).toEqual([25, 50, 100, 500, 1000]);
  });

  it("slides one value larger", () => {
    const { larger } = chipWindow(ANY_BET, THOUSAND_CREDITS_CENTS, null, true);

    const { values } = chipWindow(
      ANY_BET,
      THOUSAND_CREDITS_CENTS,
      larger,
      true,
    );

    expect(values).toEqual([50, 100, 500, 1000, 5000]);
  });

  it("slides one value smaller", () => {
    const { smaller } = chipWindow(ANY_BET, THOUSAND_CREDITS_CENTS, null, true);

    const { values } = chipWindow(
      ANY_BET,
      THOUSAND_CREDITS_CENTS,
      smaller,
      true,
    );

    expect(values).toEqual([10, 25, 50, 100, 500]);
  });

  it("stays where it was slid across a win", () => {
    const { values } = chipWindow(
      ANY_BET,
      SIX_THOUSAND_CREDITS_CENTS,
      500,
      true,
    );

    expect(values).toEqual([10, 25, 50, 100, 500]);
  });

  it("drops to the highest five with a value you can bet when none fits", () => {
    const { values } = chipWindow(ANY_BET, SIXTY_CREDITS_CENTS, 10_000, true);

    expect(values).toEqual([50, 100, 500, 1000, 5000]);
  });

  it("holds its place when stranded during a round, with the stake off the balance", () => {
    const { values } = chipWindow(ANY_BET, SIXTY_CREDITS_CENTS, 10_000, false);

    expect(values).toEqual([100, 500, 1000, 5000, 10_000]);
  });

  it("has nothing larger to slide to at the table's largest value", () => {
    const { larger } = chipWindow(
      ANY_BET,
      THOUSAND_CREDITS_CENTS,
      10_000,
      true,
    );

    expect(larger).toBeNull();
  });

  it("has nothing smaller to slide to at the table's smallest values", () => {
    const { smaller } = chipWindow(ANY_BET, THOUSAND_CREDITS_CENTS, 50, true);

    expect(smaller).toBeNull();
  });
});

describe("chipsBeyond", () => {
  const SHOWN = [25, 50, 100, 500, 1000] as const;

  it("counts the bet's chips under the window's values", () => {
    expect(chipsBeyond([1000, 5, 1, 5, 100], SHOWN).smaller).toBe(3);
  });

  it("counts the bet's chips over the window's values", () => {
    expect(chipsBeyond([5000, 100, 10_000], SHOWN).larger).toBe(2);
  });

  it("counts nothing when the window shows every chip in the bet", () => {
    expect(chipsBeyond([1000, 100], SHOWN)).toEqual({ smaller: 0, larger: 0 });
  });
});

describe("heldChipWindow", () => {
  const atThousand = { seat: 3, top: 1000 } as const;

  it("keeps the row where it was across rounds", () => {
    const { row } = heldChipWindow(
      atThousand,
      3,
      ANY_BET,
      SIX_THOUSAND_CREDITS_CENTS,
      true,
    );

    expect(row?.top).toBe(1000);
  });

  it("lets go of the row when you leave your seat", () => {
    const { held } = heldChipWindow(
      atThousand,
      null,
      ANY_BET,
      SIX_THOUSAND_CREDITS_CENTS,
      false,
    );

    expect(held).toBeNull();
  });

  it("starts the row again from the balance at a new seat", () => {
    const { row } = heldChipWindow(
      atThousand,
      5,
      ANY_BET,
      SIX_THOUSAND_CREDITS_CENTS,
      true,
    );

    expect(row?.top).toBe(5000);
  });

  it("waits for you to place a bet before setting the row at a new seat", () => {
    const { held } = heldChipWindow(
      atThousand,
      5,
      ANY_BET,
      TWENTY_CREDITS_CENTS,
      false,
    );

    expect(held).toBe(atThousand);
  });

  it("starts the row from the balance once the round you sat down in ends", () => {
    const duringRound = heldChipWindow(
      null,
      3,
      ANY_BET,
      TWENTY_CREDITS_CENTS,
      false,
    );

    const { row } = heldChipWindow(
      duringRound.held,
      3,
      ANY_BET,
      SIX_THOUSAND_CREDITS_CENTS,
      true,
    );

    expect(row?.top).toBe(5000);
  });

  it("holds the row still while you aren't placing a bet", () => {
    const { row } = heldChipWindow(
      atThousand,
      3,
      ANY_BET,
      TWENTY_CREDITS_CENTS,
      false,
    );

    expect(row?.top).toBe(1000);
  });

  it("keeps the same held place when nothing moves", () => {
    const { held } = heldChipWindow(
      atThousand,
      3,
      ANY_BET,
      SIX_THOUSAND_CREDITS_CENTS,
      true,
    );

    expect(held).toBe(atThousand);
  });

  it("holds a place you swiped to with nothing you can bet", () => {
    const swiped = {
      seat: 3,
      top: 10_000,
      swipedAtCents: SIXTY_CREDITS_CENTS,
    } as const;

    const { row } = heldChipWindow(
      swiped,
      3,
      ANY_BET,
      SIXTY_CREDITS_CENTS,
      true,
    );

    expect(row?.top).toBe(10_000);
  });

  it("drops a place you swiped to once the balance changes", () => {
    const swiped = {
      seat: 3,
      top: 10_000,
      swipedAtCents: THOUSAND_CREDITS_CENTS,
    } as const;

    const { row } = heldChipWindow(
      swiped,
      3,
      ANY_BET,
      SIXTY_CREDITS_CENTS,
      true,
    );

    expect(row?.top).toBe(5000);
  });
});
