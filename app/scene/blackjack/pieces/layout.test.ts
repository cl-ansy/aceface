import { describe, expect, it } from "vitest";

import type { CardName } from "@aceface/engine";
import type { PublicView, RoundSummary } from "@aceface/engine/blackjack";
import { SEAT_NUMBERS } from "@aceface/engine/blackjack";

import type { ChipKey } from "@/scene/blackjack/pieces/layout";
import type { PieceTarget } from "@/scene/common/timeline/moves";
import {
  cardLayout,
  chipIndex,
  chipLayout,
  chipSeat,
  insuranceChipKey,
  purseChipKey,
  stackChipKey,
} from "@/scene/blackjack/pieces/layout";
import { isFaceDown } from "@/scene/common/meshes/pose";
import {
  BACK_LAYER,
  CARD_LENGTH,
  CARD_WIDTH,
} from "@/scene/common/meshes/cards";
import {
  axes,
  corners,
  FIVE_CARDS,
  footprint,
  hand,
  handTargets,
  viewWith,
} from "@/scene/blackjack/pieces/testing/layouts";
import type { Rect } from "@/scene/blackjack/pieces/testing/layouts";

// The rank and suit printed in a card's top-left corner, measured off the
// card art: 13% of its width and 24% of its length, with a little margin.
const CORNER_INDEX = { width: 0.11, length: 0.27 } as const;

/** Separating axes: two rects overlap unless some edge normal parts them. */
function overlaps(a: Rect, b: Rect): boolean {
  return [...axes(a), ...axes(b)].every(([ax, az]) => {
    const project = (rect: Rect) =>
      corners(rect).map(([x, z]) => x * ax + z * az);
    const aRange = project(a);
    const bRange = project(b);
    return (
      Math.max(...aRange) > Math.min(...bRange) &&
      Math.max(...bRange) > Math.min(...aRange)
    );
  });
}

/**
 * Every seat with a five-card hand, doubled and insured: each kind of stack
 * at once beside every seat's cards.
 */
// 59 thousands in three columns, then a 500, four 100s and a 50: six
// columns, as wide as a purse gets.
const WIDEST_PURSE_CENTS = 5_995_000;

/** Every seat's hand on `stakeCents`, doubled unless asked, and insured for `insuranceCents`. */
function fullTable(
  stakeCents = 1000,
  insuranceCents = 500,
  doubled = true,
): PublicView {
  const view = viewWith({
    hands: SEAT_NUMBERS.map((seat) => ({
      ...hand(seat - 1, seat, FIVE_CARDS),
      doubled,
      betCents: doubled ? 2 * stakeCents : stakeCents,
    })),
    insurance: SEAT_NUMBERS.map((seat) => ({
      seat,
      kind: "insurance",
      amountCents: insuranceCents,
      answer: "taken",
      settled: false,
    })),
  });
  return {
    ...view,
    seats: Object.fromEntries(
      SEAT_NUMBERS.map((seat) => [
        seat,
        { balanceCents: WIDEST_PURSE_CENTS, betCents: null, satOut: false },
      ]),
    ),
  };
}

/** The top-left corner index, at the card's far left as its player sees it. */
function cornerIndex({ pose }: PieceTarget): Rect {
  const cos = Math.cos(pose.yaw);
  const sin = Math.sin(pose.yaw);
  const localX = -CARD_WIDTH / 2 + CORNER_INDEX.width / 2;
  const localZ = -CARD_LENGTH / 2 + CORNER_INDEX.length / 2;
  return {
    x: pose.x + localX * cos + localZ * sin,
    z: pose.z - localX * sin + localZ * cos,
    yaw: pose.yaw,
    halfWidth: CORNER_INDEX.width / 2,
    halfLength: CORNER_INDEX.length / 2,
  };
}

describe("cardLayout", () => {
  it("leaves each card's corner index uncovered by the cards after it", () => {
    const view = viewWith({ hands: [hand(0, 2, FIVE_CARDS)] });

    const cards = handTargets(cardLayout(view), 0);
    const covered = cards.flatMap((card, index) =>
      cards
        .slice(index + 1)
        .filter((later) => overlaps(cornerIndex(card), footprint(later)))
        .map(() => index),
    );

    expect(covered).toEqual([]);
  });

  it("lays the hole card face down with the back's layer", () => {
    const hole = cardLayout(viewWith({})).get("dealer:1");

    expect([hole && isFaceDown(hole.pose), hole?.layer]).toEqual([
      true,
      BACK_LAYER,
    ]);
  });

  it("gives a hand the same keys and places in the last round", () => {
    const cards: ReadonlyArray<CardName> = ["H5", "D6", "H2"];
    const lastRound: RoundSummary = {
      dealer: ["S9", "C7", "D4"],
      hands: [
        {
          seat: 3,
          hand: 0,
          cards,
          betCents: 1000,
          doubled: false,
          natural: false,
          result: "lose",
          netCents: -1000,
        },
      ],
      insurance: [],
      departedSeats: [],
    };
    const playing = viewWith({
      dealer: ["S9", "C7", "D4"],
      hands: [hand(0, 3, cards)],
    });
    const ended: PublicView = { ...playing, round: null, lastRound };

    expect(cardLayout(ended)).toEqual(cardLayout(playing));
  });
});

describe("chipIndex", () => {
  it.each([
    stackChipKey(3, 1, 4),
    insuranceChipKey(3, 4),
    purseChipKey(3, 50, 4),
  ])("reads the index of %s", (key) => {
    expect(chipIndex(key)).toBe(4);
  });
});

describe("chipSeat", () => {
  it("throws on a key with no seat", () => {
    const key: ChipKey = "stack:9:0:0";

    expect(() => chipSeat(key)).toThrow("names no seat");
  });
});

describe("the purse", () => {
  it("has no chips for a seat with no balance", () => {
    const view = fullTable();
    const broke = {
      ...view,
      seats: {
        ...view.seats,
        3: { balanceCents: 0, betCents: null, satOut: false },
      },
    };

    expect(
      [...chipLayout(broke).keys()].some((key) => key.startsWith("purse:3:")),
    ).toBe(false);
  });
});
