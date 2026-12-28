import { describe, expect, it } from "vitest";

import { createTableRules } from "@aceface/engine/blackjack";

import { shoeCounts } from "@/scene/blackjack/pieces/shoeStackBody";

const CARDS_BEHIND = 311;
const SIX_DECKS = CARDS_BEHIND + 1;

function shoeWith({
  penetration = 0.75,
  remaining = SIX_DECKS,
  cutCardReached = false,
}: {
  penetration?: number;
  remaining?: number;
  cutCardReached?: boolean;
}) {
  return {
    rules: createTableRules({ deckCount: 6, penetration }),
    shoe: { remaining, cutCardReached },
  };
}

describe("shoeCounts", () => {
  it("puts every card but the front one in the block of a full shoe", () => {
    expect(shoeCounts(shoeWith({})).behindFront).toBe(CARDS_BEHIND);
  });

  it("puts a quarter of a 0.75 penetration shoe behind the cut card", () => {
    expect(shoeCounts(shoeWith({})).inFrontOfCut).toBe(SIX_DECKS - 78);
  });

  it("puts half of a 0.5 penetration shoe behind the cut card", () => {
    expect(shoeCounts(shoeWith({ penetration: 0.5 })).inFrontOfCut).toBe(
      SIX_DECKS - 156,
    );
  });

  it("shows the cut card at the front once the cards before it are dealt", () => {
    expect(shoeCounts(shoeWith({ remaining: 78 })).inFrontOfCut).toBe(0);
  });

  it("has no cut card once it's reached", () => {
    expect(
      shoeCounts(shoeWith({ cutCardReached: true })).inFrontOfCut,
    ).toBeNull();
  });

  it("has only the front card with one card left", () => {
    expect(
      shoeCounts(shoeWith({ remaining: 1, cutCardReached: true })),
    ).toEqual({ behindFront: 0, inFrontOfCut: null });
  });

  it("shows nothing before the first shuffle, with the cut card not yet reached", () => {
    expect(shoeCounts(shoeWith({ remaining: 0 }))).toEqual({
      behindFront: 0,
      inFrontOfCut: null,
    });
  });

  it("shows nothing before the table's first view", () => {
    expect(shoeCounts(null)).toEqual({ behindFront: 0, inFrontOfCut: null });
  });
});
