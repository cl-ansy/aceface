import { describe, expect, it } from "vitest";
import { Vector3 } from "three";

import {
  publicView,
  createTableRules,
  SEAT_NUMBERS,
} from "@aceface/engine/blackjack";
import type {
  PublicView,
  SeatNumber,
  Hand,
  HandView,
} from "@aceface/engine/blackjack";

import { TABLE } from "@/lib/table";
import { cardBow } from "@/scene/blackjack/cardBow";
import { CHIP_DIAMETER } from "@/scene/blackjack/chips";
import {
  bowOffset,
  cardLayout,
  chipLayout,
  SHOE_POSE,
} from "@/scene/blackjack/layout";
import type { CardKey } from "@/scene/blackjack/layout";
import { FACE_DOWN_ROLL, NO_JITTER } from "@/scene/blackjack/pose";
import type { Jitter, Pose } from "@/scene/blackjack/pose";
import { poseMatrix } from "@/scene/blackjack/poseMatrix";
import { shoeStackMatrix } from "@/scene/blackjack/shoeStackBody";
import { PULLED_POSE } from "@/scene/blackjack/timeline/choreography";
import { messageTable } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import {
  CARD_LENGTH,
  CARD_THICKNESS,
  CARD_WIDTH,
} from "@/scene/common/meshes/cards";

const SIX_DECKS = 312;
const [firstTrough = 0, secondTrough = 0] = TABLE.chipRack.troughXs;
const RACK_SIDE_X =
  Math.max(...TABLE.chipRack.troughXs) + (secondTrough - firstTrough) / 2;
const SIGNS = [-1, 1] as const;
// Seven first cards, then the dealer's 7 up, so the deal needs no peek.
const SEVEN_SEAT_SHOE: Hand = ["H2", "H3", "H4", "H5", "H6", "S2", "S3", "D7"];
const FIVE_CARDS: Hand = ["H2", "S3", "D4", "C5", "H6"];
// A long dealer hand: eight cards, four aces and four twos.
const LONG_DEALER_HAND: Hand = ["HA", "SA", "DA", "CA", "H2", "S2", "D2", "C2"];
/** A dealer's seventh card reaches the spot a drawn card is pulled to, too rare a hand to move the spot for. */
const PAST_SIX_DEALER_CARDS: ReadonlySet<CardKey> = new Set([
  "dealer:6",
  "dealer:7",
]);
const FIRST_BASE: SeatNumber = 1;
const SECOND_BASE: SeatNumber = 2;
const STEP_MS = 5;
const DEAL_OVER_MS = 15_000;

type Point = { readonly x: number; readonly z: number };
/** A card as the table draws it: its pose with its jitter. */
type Drawn = { readonly pose: Pose; readonly jitter: Jitter };

/** Every corner of a full shoe: the front card's and the block's behind it. */
function shoeCorners(): ReadonlyArray<Vector3> {
  const front = poseMatrix(SHOE_POSE, NO_JITTER);
  const stack = shoeStackMatrix(SIX_DECKS - 1);
  return SIGNS.flatMap((x) =>
    SIGNS.flatMap((z) => [
      ...SIGNS.map((y) =>
        new Vector3(
          (x * CARD_WIDTH) / 2,
          (y * CARD_THICKNESS) / 2,
          (z * CARD_LENGTH) / 2,
        ).applyMatrix4(front),
      ),
      ...[0, 1].map((y) =>
        new Vector3(
          (x * CARD_WIDTH) / 2,
          y,
          (z * CARD_LENGTH) / 2,
        ).applyMatrix4(stack),
      ),
    ]),
  );
}

/** Every frame each card of a seven-seat deal shows, shoe to slot. */
function dealtFrames(): ReadonlyArray<Drawn> {
  const table = messageTable(SEAT_NUMBERS, SEVEN_SEAT_SHOE);
  const timeline = createTimeline({ onWake: () => undefined });
  timeline.receive(table.snapshot(), 0);
  let deal = table.snapshot();
  for (const seat of SEAT_NUMBERS) {
    deal = table.bet(seat);
    timeline.receive(deal, 0);
  }
  const keys = [...cardLayout(publicView(deal.view)).keys()].filter(
    (key) => key !== "shoe",
  );
  const frames: Array<Drawn> = [];
  for (let now = 0; now < DEAL_OVER_MS; now += STEP_MS) {
    timeline.advance(now);
    for (const key of keys) {
      const frame = timeline.frameFor(key);
      if (frame?.visible) {
        frames.push({ pose: frame.pose, jitter: frame.jitter });
      }
    }
  }
  return frames;
}

/** Across a card, from edge to edge, as shares of its half width. */
const ACROSS = [-1, -0.5, 0, 0.5, 1] as const;

/** Points round a card as the model shapes it, as bowed as its pose bows it: its top and underside across its width, at both ends. */
function cardCorners(
  pose: Pose,
  jitter: Jitter = NO_JITTER,
): ReadonlyArray<Vector3> {
  const matrix = poseMatrix(pose, jitter);
  const bow = cardBow(pose);
  return ACROSS.flatMap((across) => {
    const x = (across * CARD_WIDTH) / 2;
    return SIGNS.flatMap((side) =>
      SIGNS.map((z) =>
        new Vector3(
          x,
          bow * bowOffset("H2", x) + (side * CARD_THICKNESS) / 2,
          (z * CARD_LENGTH) / 2,
        ).applyMatrix4(matrix),
      ),
    );
  });
}

/** How far a point lies behind the shoe's front card's centre, along its face. */
function shoeDepth(point: Vector3): number {
  const front = poseMatrix(SHOE_POSE, NO_JITTER);
  const normal = new Vector3(0, 1, 0).transformDirection(front);
  const centre = new Vector3().setFromMatrixPosition(front);
  return point.clone().sub(centre).dot(normal);
}

function cross(origin: Point, a: Point, b: Point): number {
  return (
    (a.x - origin.x) * (b.z - origin.z) - (a.z - origin.z) * (b.x - origin.x)
  );
}

/** Andrew's monotone chain: the convex outline round the points, seen from above. */
function outline(points: ReadonlyArray<Point>): ReadonlyArray<Point> {
  const sorted = points.toSorted((a, b) => a.x - b.x || a.z - b.z);
  const half = (ordered: ReadonlyArray<Point>) => {
    const chain: Array<Point> = [];
    for (const point of ordered) {
      while (
        chain.length >= 2 &&
        cross(chain.at(-2) ?? point, chain.at(-1) ?? point, point) <= 0
      ) {
        chain.pop();
      }
      chain.push(point);
    }
    return chain.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.toReversed())];
}

/** Separating axes: two convex outlines overlap unless an edge of one splits them. */
function overlaps(a: ReadonlyArray<Point>, b: ReadonlyArray<Point>): boolean {
  for (const shape of [a, b]) {
    for (const [index, start] of shape.entries()) {
      const end = shape[(index + 1) % shape.length] ?? start;
      const axis = { x: start.z - end.z, z: end.x - start.x };
      const project = (points: ReadonlyArray<Point>) =>
        points.map(({ x, z }) => x * axis.x + z * axis.z);
      const ofA = project(a);
      const ofB = project(b);
      if (
        Math.max(...ofA) <= Math.min(...ofB) ||
        Math.max(...ofB) <= Math.min(...ofA)
      ) {
        return false;
      }
    }
  }
  return true;
}

function fiveCardHand(id: number, seat: SeatNumber): HandView {
  return {
    id,
    seat,
    cards: FIVE_CARDS,
    betCents: 2000,
    fromSplit: seat === FIRST_BASE,
    doubled: true,
    status: "stood",
    settlement: null,
  };
}

/**
 * The most the shoe's neighbours spread toward it: first base split three
 * ways, every hand five cards and doubled, first base insured, second base
 * beside it, and the dealer's longest likely hand.
 */
function crowdedCorner(): PublicView {
  return {
    seq: 1,
    rules: createTableRules({}),
    phase: "playing",
    seats: {},
    round: {
      dealer: LONG_DEALER_HAND,
      holeCardRevealed: true,
      hands: [
        fiveCardHand(0, FIRST_BASE),
        fiveCardHand(1, FIRST_BASE),
        fiveCardHand(2, FIRST_BASE),
        fiveCardHand(3, SECOND_BASE),
      ],
      insurance: [
        {
          seat: FIRST_BASE,
          kind: "insurance",
          amountCents: 1000,
          answer: "taken",
          settled: false,
        },
      ],
      departedSeats: [],
    },
    lastRound: null,
    shoe: { remaining: SIX_DECKS, cutCardReached: false },
  };
}

function chipCorners(pose: Pose): ReadonlyArray<Point> {
  return SIGNS.flatMap((x) =>
    SIGNS.map((z) => ({
      x: pose.x + (x * CHIP_DIAMETER) / 2,
      z: pose.z + (z * CHIP_DIAMETER) / 2,
    })),
  );
}

describe("a full shoe", () => {
  it("stays inside the dealer's edge", () => {
    expect(Math.min(...shoeCorners().map(({ z }) => z))).toBeGreaterThan(
      TABLE.dealerEdgeZ,
    );
  });

  it("stays clear of the chip rack", () => {
    const rack = SIGNS.flatMap((x) =>
      [TABLE.chipRack.dealerEndZ, TABLE.chipRack.playerEndZ].map((z) => ({
        x: x * RACK_SIDE_X,
        z,
      })),
    );

    expect(overlaps(outline(shoeCorners()), outline(rack))).toBe(false);
  });

  it("stays clear of first base's and the dealer's cards", () => {
    const shoe = outline(shoeCorners());

    const touching = [...cardLayout(crowdedCorner())].flatMap(
      ([key, { pose }]) =>
        key !== "shoe" && overlaps(outline(cardCorners(pose)), shoe)
          ? [key]
          : [],
    );

    expect(touching).toEqual([]);
  });

  it("stays clear of first base's chips", () => {
    const shoe = outline(shoeCorners());

    const touching = [...chipLayout(crowdedCorner())].flatMap(
      ([key, { pose }]) =>
        overlaps(outline(chipCorners(pose)), shoe) ? [key] : [],
    );

    expect(touching).toEqual([]);
  });

  it("stays above the felt", () => {
    expect(Math.min(...shoeCorners().map(({ y }) => y))).toBeGreaterThanOrEqual(
      TABLE.feltY,
    );
  });
});

describe("a card pulled out of the shoe", () => {
  const pulled = outline(cardCorners(PULLED_POSE));

  it("lies clear of the hands round it, the dealer's up to six cards", () => {
    const touching = [...cardLayout(crowdedCorner())].flatMap(
      ([key, { pose }]) =>
        !PAST_SIX_DEALER_CARDS.has(key) &&
        overlaps(outline(cardCorners(pose)), pulled)
          ? [key]
          : [],
    );

    expect(touching).toEqual([]);
  });

  it("lies clear of the chips round it", () => {
    const touching = [...chipLayout(crowdedCorner())].flatMap(
      ([key, { pose }]) =>
        overlaps(outline(chipCorners(pose)), pulled) ? [key] : [],
    );

    expect(touching).toEqual([]);
  });
});

describe("a deal", () => {
  const frames = dealtFrames();

  it("plays out, so the checks below see cards in motion", () => {
    expect(frames.some(({ pose }) => pose.roll > FACE_DOWN_ROLL)).toBe(true);
  });

  it("never takes a card below the felt", () => {
    const lowest = frames
      .flatMap(({ pose, jitter }) =>
        cardCorners(pose, jitter).map(({ y }) => y),
      )
      .reduce((low, y) => Math.min(low, y), Infinity);

    expect(lowest).toBeGreaterThanOrEqual(TABLE.feltY);
  });

  it("never pushes a card back into the shoe while it leans", () => {
    const leaning = frames.filter(({ pose }) => pose.roll > FACE_DOWN_ROLL);

    const deepest = leaning
      .flatMap(({ pose, jitter }) => cardCorners(pose, jitter).map(shoeDepth))
      .reduce((deep, depth) => Math.max(deep, depth), -Infinity);

    expect(deepest).toBeLessThanOrEqual(CARD_THICKNESS / 2 + 1e-9);
  });

  it("never passes a card through the shoe once it lies down", () => {
    const shoe = outline(shoeCorners());
    const lying = frames.filter(({ pose }) => pose.roll <= FACE_DOWN_ROLL);

    const crossing = lying.filter(({ pose, jitter }) =>
      overlaps(outline(cardCorners(pose, jitter)), shoe),
    );

    expect(crossing).toEqual([]);
  });
});
