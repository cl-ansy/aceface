import { describe, expect, it } from "vitest";

import { DECK } from "./cards.ts";

const DECK_SIZE = 52;

describe("DECK", () => {
  it("holds 52 distinct cards", () => {
    const distinctCards = new Set(DECK);

    expect(distinctCards.size).toBe(DECK_SIZE);
  });
});
