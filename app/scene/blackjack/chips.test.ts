import { describe, expect, it } from "vitest";
import { z } from "zod";

import chipList from "/public/assets/chips/chips.json?raw";
import chipTexture from "/public/assets/chips/chips.ktx2?inline";

import {
  CENTS_PER_CREDIT,
  DEFAULT_TABLE_RULES,
} from "@aceface/engine/blackjack";

import { CHIP_DENOMINATIONS } from "@/lib/chips";
import { STARTING_BALANCE_CENTS } from "@/connection/LocalTable";
import {
  chipStack,
  MAX_CHIPS_PER_STACK,
  MAX_PURSE_CHIPS,
  MAX_PURSE_COLUMN,
  PURSE_DENOMINATIONS,
  PURSE_TOP_MIN,
  purseRuns,
} from "@/scene/blackjack/chips";

// The KTX2 header: a 12-byte identifier, then uint32 fields vkFormat,
// typeSize, pixelWidth, pixelHeight, pixelDepth and layerCount.
const LAYER_COUNT_OFFSET = 32;

// Every whole credit to 200,000, the balances the purse's limits are held to.
const EVERY_BALANCE_CENTS = Array.from(
  { length: 200_001 },
  (_, credits) => credits * CENTS_PER_CREDIT,
);
const MAX_PURSE_COLUMNS = 6;

// Math.max spreads its arguments onto the stack, which 200,000 overflows.
function largestOver(values: ReadonlyArray<number>): number {
  return values.reduce((largest, value) => Math.max(largest, value), 0);
}

describe("chipStack", () => {
  it("draws a 10,000 bet as one chip", () => {
    expect(chipStack(10_000 * CENTS_PER_CREDIT)).toEqual([10_000]);
  });

  it("breaks the credits largest first", () => {
    expect(chipStack(1250)).toEqual([10, 1, 1]);
  });

  it("draws no chip for a fraction of a credit", () => {
    expect(chipStack(150)).toEqual([1]);
  });

  it("draws every credit of an amount under 30,000 credits", () => {
    const stack = chipStack(2_999_900);

    expect(stack.reduce((sum, chip) => sum + chip, 0)).toBe(29_999);
  });

  it(`draws no more than ${MAX_CHIPS_PER_STACK} chips of a bigger amount`, () => {
    const stack = chipStack(4_000_000_000);

    expect(stack).toHaveLength(MAX_CHIPS_PER_STACK);
  });
});

function bytesOf(dataUrl: string): Uint8Array {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

describe("the chip texture", () => {
  it("lists its layers in CHIP_DENOMINATIONS order", () => {
    expect(z.array(z.number()).parse(JSON.parse(chipList))).toEqual(
      CHIP_DENOMINATIONS,
    );
  });

  it("has a layer for every value", () => {
    const view = new DataView(bytesOf(chipTexture).buffer);

    expect(view.getUint32(LAYER_COUNT_OFFSET, true)).toBe(
      CHIP_DENOMINATIONS.length,
    );
  });
});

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
    const after = STARTING_BALANCE_CENTS - DEFAULT_TABLE_RULES.minBetCents;

    expect(purseRuns(after)[0]?.denomination).toBe(
      purseRuns(STARTING_BALANCE_CENTS)[0]?.denomination,
    );
  });

  it("shows the starting balance as twenty fifties", () => {
    expect(purseRuns(STARTING_BALANCE_CENTS)).toEqual([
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
