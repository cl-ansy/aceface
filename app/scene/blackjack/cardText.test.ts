import { describe, expect, it } from "vitest";

import { HIDDEN_CARD } from "@aceface/engine/blackjack";

import { dealerLabel, totalLabel } from "@/scene/blackjack/cardText";

describe("totalLabel", () => {
  it("adds up a hard hand", () => {
    expect(totalLabel(["DJ", "C9"], false)).toBe("19");
  });

  it("marks a soft hand", () => {
    expect(totalLabel(["HA", "S6"], false)).toBe("soft 17");
  });

  it("calls a hand over 21 a bust", () => {
    expect(totalLabel(["S5", "SJ", "DQ"], false)).toBe("bust");
  });

  it("calls a natural a blackjack", () => {
    expect(totalLabel(["HA", "DK"], true)).toBe("blackjack");
  });

  it("counts only the face-up cards", () => {
    expect(totalLabel(["S9", HIDDEN_CARD], false)).toBe("9");
  });

  it("is empty with no face-up cards", () => {
    expect(totalLabel([], false)).toBe("");
  });
});

describe("dealerLabel", () => {
  it("calls two face-up cards making 21 a blackjack", () => {
    expect(dealerLabel(["HA", "DK"])).toBe("blackjack");
  });

  it("gives only the face-up card's total beside a hidden one", () => {
    expect(dealerLabel(["DK", HIDDEN_CARD])).toBe("10");
  });

  it("calls nothing a blackjack while a card is hidden", () => {
    expect(dealerLabel(["HA", "DK", HIDDEN_CARD])).toBe("soft 21");
  });

  it("gives the total of a 21 in three cards", () => {
    expect(dealerLabel(["D7", "C7", "S7"])).toBe("21");
  });

  it("is empty with no cards", () => {
    expect(dealerLabel([])).toBe("");
  });
});
