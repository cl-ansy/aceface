import { describe, expect, it } from "vitest";

import { cardValue, handValue, hiLoCount, isTwoCardTwentyOne } from "./hand.ts";

describe("cardValue", () => {
  it.each(["HT", "SJ", "CQ", "DK"] as const)("counts %s as 10", (card) => {
    expect(cardValue(card)).toBe(10);
  });
});

describe("hiLoCount", () => {
  it("adds one for each of 2 to 6", () => {
    expect(hiLoCount(["H2", "S3", "C4", "D5", "H6"])).toBe(5);
  });

  it("counts nothing for 7 to 9", () => {
    expect(hiLoCount(["H7", "S8", "C9"])).toBe(0);
  });

  it("takes one off for each ten-value card and ace", () => {
    expect(hiLoCount(["HT", "SJ", "CQ", "DK", "HA"])).toBe(-5);
  });
});

describe("handValue", () => {
  it("counts A-6 as soft 17", () => {
    expect(handValue(["HA", "S6"])).toEqual({ total: 17, soft: true });
  });

  it("counts A-6-T as hard 17", () => {
    expect(handValue(["HA", "S6", "CT"])).toEqual({ total: 17, soft: false });
  });

  it("counts A-A-9 as soft 21", () => {
    expect(handValue(["HA", "SA", "C9"])).toEqual({ total: 21, soft: true });
  });

  it("counts A-A as soft 12", () => {
    expect(handValue(["HA", "SA"])).toEqual({ total: 12, soft: true });
  });
});

describe("isTwoCardTwentyOne", () => {
  it("accepts an ace and a ten-value card", () => {
    expect(isTwoCardTwentyOne(["HA", "SK"])).toBe(true);
  });

  it("refuses a three-card 21", () => {
    expect(isTwoCardTwentyOne(["H7", "S7", "C7"])).toBe(false);
  });
});
