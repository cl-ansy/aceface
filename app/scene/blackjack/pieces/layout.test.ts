import { describe, expect, it } from "vitest";

import type { CardName } from "@aceface/engine";
import type { PublicView, RoundSummary } from "@aceface/engine/blackjack";
import { SEAT_NUMBERS } from "@aceface/engine/blackjack";

import { Vector3 } from "three";

import { TABLE } from "@/lib/table";
import { FACE_DOWN_BOW } from "@/scene/blackjack/pieces/cardRests";
import { MAX_PURSE_COLUMN } from "@/scene/blackjack/pieces/purse";
import type { ChipKey } from "@/scene/blackjack/pieces/layout";
import type { PieceTarget } from "@/scene/common/timeline/moves";
import {
  cardLayout,
  chipIndex,
  chipLayout,
  chipSeat,
  insuranceChipKey,
  purseChipKey,
  SHOE_POSE,
  stackChipKey,
} from "@/scene/blackjack/pieces/layout";
import {
  FACE_UP_ROLL,
  isFaceDown,
  NO_JITTER,
} from "@/scene/common/meshes/pose";
import type { Pose } from "@/scene/common/meshes/pose";
import {
  BACK_LAYER,
  CARD_BOW,
  CARD_LENGTH,
  CARD_THICKNESS,
  CARD_WIDTH,
} from "@/scene/common/meshes/cards";
import { poseMatrix } from "@/scene/common/meshes/poseMatrix";
import { CHIP_DIAMETER } from "@/scene/common/meshes/chipModel";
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

/** A chip stack's footprint: its round base, boxed. */
function chipFootprint({ pose }: PieceTarget): Rect {
  return {
    x: pose.x,
    z: pose.z,
    yaw: pose.yaw,
    halfWidth: CHIP_DIAMETER / 2,
    halfLength: CHIP_DIAMETER / 2,
  };
}

/** Every stack once, by where its chips stand. */
function chipStacks(view: PublicView): ReadonlyArray<Rect> {
  const stacks = new Map<string, Rect>();
  for (const target of chipLayout(view).values()) {
    stacks.set(
      `${target.pose.x.toFixed(6)},${target.pose.z.toFixed(6)}`,
      chipFootprint(target),
    );
  }
  return [...stacks.values()];
}

/**
 * Every seat with a five-card hand, doubled and insured: each kind of stack
 * at once beside every seat's cards.
 */
// 59 thousands in three columns, then a 500, four 100s and a 50: six
// columns, as wide as a purse gets.
const WIDEST_PURSE_CENTS = 5_995_000;
const THOUSAND_CREDITS_CENTS = 100_000;
// Thirty 10,000s, two stacks a wager.
const BIG_STAKE_CENTS = 30_000_000;
const ONE_CREDIT_CENTS = 100;
// Every balance up to 2,500 credits, so the purse breaks every way it can.
const PURSE_BALANCES_CENTS = Array.from(
  { length: 2501 },
  (_, credits) => credits * ONE_CREDIT_CENTS,
);

/** An empty table where seat 3 has `balanceCents` and nothing else does. */
function purseOf(balanceCents: number): PublicView {
  const view = viewWith({});
  return {
    ...view,
    seats: { 3: { balanceCents, betCents: null, satOut: false } },
  };
}

function isSamePose(a: Pose, b: Pose): boolean {
  return (
    Math.abs(a.x - b.x) < EPSILON &&
    Math.abs(a.y - b.y) < EPSILON &&
    Math.abs(a.z - b.z) < EPSILON
  );
}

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

function anyOverlap(
  first: ReadonlyArray<PieceTarget>,
  second: ReadonlyArray<PieceTarget>,
): boolean {
  return first.some((a) =>
    second.some((b) => overlaps(footprint(a), footprint(b))),
  );
}

/** Out of the card's back, which faces local -y. */
function shoeBackNormal(): Vector3 {
  return new Vector3(0, -1, 0)
    .transformDirection(poseMatrix(SHOE_POSE, NO_JITTER))
    .normalize();
}

describe("cardLayout", () => {
  it("keeps every seat's five-card hand clear of its neighbours'", () => {
    const view = viewWith({
      hands: SEAT_NUMBERS.map((seat) => hand(seat - 1, seat, FIVE_CARDS)),
    });

    const layout = cardLayout(view);
    const bySeat = SEAT_NUMBERS.map((seat) => handTargets(layout, seat - 1));

    expect(
      bySeat
        .slice(1)
        .some((cards, index) => anyOverlap(bySeat[index] ?? [], cards)),
    ).toBe(false);
  });

  it("lays a seat's split hands side by side without overlapping", () => {
    const view = viewWith({
      hands: [
        hand(0, 4, FIVE_CARDS),
        hand(1, 4, FIVE_CARDS),
        hand(2, 4, FIVE_CARDS),
      ],
    });

    const layout = cardLayout(view);
    const hands = [0, 1, 2].map((id) => handTargets(layout, id));

    expect([
      anyOverlap(hands[0] ?? [], hands[1] ?? []),
      anyOverlap(hands[1] ?? [], hands[2] ?? []),
    ]).toEqual([false, false]);
  });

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

  it("keeps the face-down hole card's middle clear of the felt", () => {
    const hole = cardLayout(viewWith({})).get("dealer:1");

    expect(
      (hole?.pose.y ?? 0) - (CARD_THICKNESS + FACE_DOWN_BOW * CARD_BOW) / 2,
    ).toBeGreaterThan(TABLE.feltY);
  });

  it("leans the upcard on the face-down hole card, its free edge down", () => {
    const cards = cardLayout(viewWith({}));
    const upcard = cards.get("dealer:0")?.pose;
    const hole = cards.get("dealer:1")?.pose;

    expect([
      (upcard?.y ?? 0) > (hole?.y ?? 0),
      (upcard?.roll ?? 0) > FACE_UP_ROLL,
    ]).toEqual([true, true]);
  });

  it("lays the revealed hole card on the upcard", () => {
    const cards = cardLayout(viewWith({ dealer: ["S9", "C7"] }));

    expect(cards.get("dealer:1")?.pose.y).toBeGreaterThan(
      cards.get("dealer:0")?.pose.y ?? Infinity,
    );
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

  it("shows the shoe's next card while the shoe holds any", () => {
    const view = viewWith({});

    expect(cardLayout(view).get("shoe")?.layer).toBe(BACK_LAYER);
  });

  it("rests the shoe's front card on the felt", () => {
    const matrix = poseMatrix(SHOE_POSE, NO_JITTER);
    const corners = [-1, 1].flatMap((x) =>
      [-1, 1].flatMap((y) =>
        [-1, 1].map((z) =>
          new Vector3(
            (x * CARD_WIDTH) / 2,
            (y * (CARD_THICKNESS + CARD_BOW)) / 2,
            (z * CARD_LENGTH) / 2,
          ).applyMatrix4(matrix),
        ),
      ),
    );

    expect(Math.min(...corners.map(({ y }) => y))).toBeCloseTo(TABLE.feltY, 2);
  });

  it("shows the shoe's front card's back to the room above", () => {
    expect(shoeBackNormal().y).toBeGreaterThan(0);
  });

  it("points the shoe's mouth into the play area, at the middle box", () => {
    const back = shoeBackNormal();
    const middleBox = TABLE.bettingBoxes[3];
    if (middleBox === undefined) {
      throw new Error("The table has no middle box");
    }

    const mouth = Math.atan2(back.z, back.x);
    const toBox = Math.atan2(
      middleBox.z - SHOE_POSE.z,
      middleBox.x - SHOE_POSE.x,
    );

    expect(mouth).toBeCloseTo(toBox);
  });

  it("drops the shoe's card once the shoe is empty", () => {
    const view: PublicView = {
      ...viewWith({}),
      shoe: { remaining: 0, cutCardReached: true },
    };

    expect(cardLayout(view).has("shoe")).toBe(false);
  });
});

describe("chipLayout", () => {
  it("keeps every chip stack clear of every card", () => {
    const view = fullTable();
    const cards = [...cardLayout(view).values()].map(footprint);

    const touching = chipStacks(view).filter((stack) =>
      cards.some((card) => overlaps(stack, card)),
    );

    expect(touching).toEqual([]);
  });

  // Neighbours that both double a two-stack bet still touch on the new table.
  it("keeps two-stack wagers clear of every card", () => {
    const view = fullTable(BIG_STAKE_CENTS, BIG_STAKE_CENTS, false);
    const cards = [...cardLayout(view).values()].map(footprint);

    const touching = chipStacks(view).filter((stack) =>
      cards.some((card) => overlaps(stack, card)),
    );

    expect(touching).toEqual([]);
  });

  it("keeps two-stack wagers clear of each other", () => {
    const stacks = chipStacks(
      fullTable(BIG_STAKE_CENTS, BIG_STAKE_CENTS, false),
    );

    const touching = stacks.filter((stack, index) =>
      stacks.some(
        (other, otherIndex) => otherIndex !== index && overlaps(stack, other),
      ),
    );

    expect(touching).toEqual([]);
  });

  it("keeps chip stacks clear of each other", () => {
    const stacks = chipStacks(fullTable());

    const touching = stacks.filter((stack, index) =>
      stacks.some(
        (other, otherIndex) => otherIndex !== index && overlaps(stack, other),
      ),
    );

    expect(touching).toEqual([]);
  });
});

// Positions are worked out in floating point.
const EPSILON = 1e-9;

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
  it("stacks no column past MAX_PURSE_COLUMN", () => {
    const layout = chipLayout(fullTable());
    const columns = Map.groupBy(
      [...layout].filter(([key]) => key.startsWith("purse:3:")),
      ([, { pose }]) => `${pose.x.toFixed(6)},${pose.z.toFixed(6)}`,
    );

    expect(
      [...columns.values()].every((chips) => chips.length <= MAX_PURSE_COLUMN),
    ).toBe(true);
  });

  it("puts the largest denomination on the player's left", () => {
    const layout = chipLayout(fullTable());
    const thousand = layout.get("purse:3:1000:0")?.pose;
    const fifty = layout.get("purse:3:50:0")?.pose;

    // Seat 3's player faces the dealer, so their left is toward seat 4.
    expect((thousand?.x ?? 0) < (fifty?.x ?? 0)).toBe(true);
  });

  it("leaves the rest of the purse in place when a bet breaks a 50", () => {
    const before = chipLayout(purseOf(THOUSAND_CREDITS_CENTS));

    const after = chipLayout(
      purseOf(THOUSAND_CREDITS_CENTS - ONE_CREDIT_CENTS),
    );

    const moved = [...before].filter(([key, target]) => {
      const kept = after.get(key);
      return kept !== undefined && !isSamePose(kept.pose, target.pose);
    });
    expect(moved).toEqual([]);
  });

  it("gives every purse column a spot of its own at any balance", () => {
    const crowded = PURSE_BALANCES_CENTS.filter((balanceCents) => {
      const columns = new Map<string, string>();
      for (const [key, { pose }] of chipLayout(purseOf(balanceCents))) {
        const denomination = key.split(":")[2] ?? "";
        const spot = `${pose.x.toFixed(6)},${pose.z.toFixed(6)}`;
        if ((columns.get(spot) ?? denomination) !== denomination) {
          return true;
        }
        columns.set(spot, denomination);
      }
      return false;
    });

    expect(crowded).toEqual([]);
  });

  it("stands every seat's widest purse inside the felt's edge", () => {
    const view = viewWith({});
    const widest = {
      ...view,
      seats: Object.fromEntries(
        SEAT_NUMBERS.map((seat) => [
          seat,
          { balanceCents: WIDEST_PURSE_CENTS, betCents: null, satOut: false },
        ]),
      ),
    };

    const reach = Math.max(
      ...[...chipLayout(widest)].flatMap(([key, { pose }]) =>
        key.startsWith("purse:")
          ? [
              Math.hypot(
                pose.x - TABLE.railCentre.x,
                pose.z - TABLE.railCentre.z,
              ) +
                CHIP_DIAMETER / 2,
            ]
          : [],
      ),
    );

    expect(reach).toBeLessThan(TABLE.feltEdgeRadius);
  });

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
