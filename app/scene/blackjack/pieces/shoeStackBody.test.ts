import { describe, expect, it } from "vitest";

import { createTableRules, publicView } from "@aceface/engine/blackjack";
import type { PublicView } from "@aceface/engine/blackjack";

import {
  discardCount,
  shoeCounts,
} from "@/scene/blackjack/pieces/shoeStackBody";
import { messageTable } from "@/scene/blackjack/timeline/testing";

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

/** Two cards for a seat and two for the dealer. */
const DEALT = 4;

/** A round on the table, or over, with this many cards left in its six-deck shoe. */
function roundWith(remaining: number, isOver = false): PublicView {
  const table = messageTable([3], ["ST", "D7", "S8", "CT"], {
    rules: { deckCount: 6 },
  });
  const dealt = table.bet();
  const { view } = isOver ? table.act({ type: "stand" }) : dealt;
  return publicView({ ...view, shoe: { ...view.shoe, remaining } });
}

describe("discardCount", () => {
  it("is none for a shoe's first round", () => {
    expect(discardCount(roundWith(SIX_DECKS - DEALT))).toBe(0);
  });

  it("is what's in neither the shoe nor the round", () => {
    expect(discardCount(roundWith(200))).toBe(SIX_DECKS - 200 - DEALT);
  });

  it("leaves out a finished round's cards while they lie on the table", () => {
    expect(discardCount(roundWith(200, true))).toBe(SIX_DECKS - 200 - DEALT);
  });

  it("has a finished round's cards once it's cleared", () => {
    const cleared = { ...roundWith(200, true), lastRound: null };

    expect(discardCount(cleared)).toBe(SIX_DECKS - 200);
  });

  it("stops at none after a fresh deck, which makes more cards than a full shoe", () => {
    expect(discardCount(roundWith(SIX_DECKS))).toBe(0);
  });
});
