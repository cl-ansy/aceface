import { describe, expect, it } from "vitest";

import { DECK } from "./cards.ts";
import { shuffleCards } from "./shoe.ts";

const SIX_DECKS = Array.from({ length: 6 }, () => DECK).flat();

const sorted = (cards: ReadonlyArray<string>) => cards.toSorted();

describe("shuffleCards", () => {
  it("returns a permutation of one deck", () => {
    const shuffled = shuffleCards(DECK, (bound) => bound - 1);

    expect(sorted(shuffled)).toEqual(sorted(DECK));
  });

  it("returns a permutation of six decks", () => {
    let draw = 0;
    const shuffled = shuffleCards(SIX_DECKS, (bound) => {
      draw += 7;
      return draw % bound;
    });

    expect(sorted(shuffled)).toEqual(sorted(SIX_DECKS));
  });

  it("swaps each position with the one randomInt picks", () => {
    const shuffled = shuffleCards(["H2", "H3", "H4", "H5"], () => 0);

    expect(shuffled).toEqual(["H3", "H4", "H5", "H2"]);
  });
});
