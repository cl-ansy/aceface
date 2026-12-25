import { describe, expect, it } from "vitest";

import type { ChartRow } from "@aceface/engine/blackjack";

import {
  cellCode,
  isSpot,
  rowLabel,
} from "@/scene/blackjack/panels/cheatSheetText";

const SIX_INDEX = 4;

const TEENS: ChartRow = { kind: "hard", values: [13, 14], cells: [] };

describe("rowLabel", () => {
  it("gives totals that play alike as a range", () => {
    expect(rowLabel(TEENS)).toBe("13–14");
  });

  it("gives a total on its own as one number", () => {
    expect(rowLabel({ ...TEENS, values: [15] })).toBe("15");
  });

  it("gives a pair as its two cards", () => {
    expect(rowLabel({ kind: "pair", values: [1], cells: [] })).toBe("A,A");
  });
});

describe("cellCode", () => {
  it("is the move's key", () => {
    expect(cellCode({ move: "split", otherwise: null })).toBe("P");
  });

  it("adds what to do when a double isn't allowed", () => {
    expect(cellCode({ move: "double", otherwise: "stand" })).toBe("Ds");
  });
});

describe("isSpot", () => {
  it("finds a total inside a row of several", () => {
    const spot = {
      hand: { kind: "hard", value: 14 },
      upCardValue: 6,
    } as const;

    expect(isSpot(spot, TEENS, SIX_INDEX)).toBe(true);
  });

  it("doesn't take a soft total for a hard one", () => {
    const spot = {
      hand: { kind: "soft", value: 14 },
      upCardValue: 6,
    } as const;

    expect(isSpot(spot, TEENS, SIX_INDEX)).toBe(false);
  });

  it("is nowhere while you've nothing to decide", () => {
    expect(isSpot(null, TEENS, SIX_INDEX)).toBe(false);
  });
});
