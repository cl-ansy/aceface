import { describe, expect, it } from "vitest";

import { DECK } from "./cards.ts";
import type { CardName } from "./cards.ts";
import { shuffleCards } from "./shoe.ts";

const SIX_DECKS = Array.from({ length: 6 }, () => DECK).flat();

const sorted = (cards: ReadonlyArray<string>) => cards.toSorted();

/** The order `shuffleCards` gives for each sequence of draws it can make. */
function everyShuffle(cards: ReadonlyArray<CardName>): ReadonlyArray<string> {
  const orders: Array<string> = [];
  let sequenceCount = 1;
  for (let sequence = 0; sequence < sequenceCount; sequence += 1) {
    let rest = sequence;
    let count = 1;
    const order = shuffleCards(cards, (bound) => {
      const draw = rest % bound;
      rest = Math.floor(rest / bound);
      count *= bound;
      return draw;
    });
    orders.push(order.join(" "));
    sequenceCount = count;
  }
  return orders;
}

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

  it("gives each order of four cards once over every sequence of draws", () => {
    const orders = everyShuffle(["H2", "H3", "H4", "H5"]);

    expect({ shuffles: orders.length, orders: new Set(orders).size }).toEqual({
      shuffles: 24,
      orders: 24,
    });
  });
});
