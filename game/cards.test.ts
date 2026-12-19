import { describe, expect, it } from "vitest";

import { DECK, isCardName } from "./cards.ts";

const DECK_SIZE = 52;

describe("DECK", () => {
  it("holds 52 distinct cards", () => {
    const distinctCards = new Set(DECK);

    expect(distinctCards.size).toBe(DECK_SIZE);
  });
});

describe("isCardName", () => {
  it("accepts every card in the deck", () => {
    expect(DECK.every(isCardName)).toBe(true);
  });

  it.each(["0", "H1", "HA "])("refuses %j", (value) => {
    expect(isCardName(value)).toBe(false);
  });
});
