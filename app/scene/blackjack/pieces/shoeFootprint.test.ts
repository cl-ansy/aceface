import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import type { Matrix4 } from "three";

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

import type { TableMessage } from "@/connection/TableConnection";
import { TABLE } from "@/lib/table";
import { cardBow } from "@/scene/blackjack/pieces/cardBow";
import { bowOffset } from "@/scene/blackjack/pieces/cardRests";
import {
  cardLayout,
  chipLayout,
  SHOE_POSE,
} from "@/scene/blackjack/pieces/layout";
import type { CardKey } from "@/scene/blackjack/pieces/layout";
import { FACE_DOWN_ROLL, NO_JITTER } from "@/scene/blackjack/pieces/pose";
import type { Jitter, Pose } from "@/scene/blackjack/pieces/pose";
import { poseMatrix } from "@/scene/blackjack/pieces/poseMatrix";
import { blockMatrix, shoeBlock } from "@/scene/blackjack/pieces/shoeStackBody";
import { PULLED_POSE } from "@/scene/blackjack/timeline/paths";
import {
  shuffleFrame,
  shuffleLength,
} from "@/scene/blackjack/timeline/shuffle";
import { messageTable } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import {
  CARD_LENGTH,
  CARD_THICKNESS,
  CARD_WIDTH,
} from "@/scene/common/meshes/cards";
import { CHIP_DIAMETER, CHIP_THICKNESS } from "@/scene/common/meshes/chipModel";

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
const PAST_FOUR_DEALER_CARDS: ReadonlySet<CardKey> = new Set([
  "dealer:4",
  "dealer:5",
  ...PAST_SIX_DEALER_CARDS,
]);
/** A block lower than this over the felt could touch what lies on it. */
const PILE_CLEARANCE = 0.05;
const FIRST_BASE: SeatNumber = 1;
const SECOND_BASE: SeatNumber = 2;
const LAST_BASE: SeatNumber = 7;
// First base gets 2 and 4, last base 3 and 5, the dealer an ace up and a 7,
// and the hits are a 6 and an 8.
const INSURED_SHOE: Hand = ["H2", "H3", "DA", "S4", "S5", "C7", "D6", "C8"];
/** Across a card and along it, as shares of its half width and half length. */
const CARD_GRID = Array.from({ length: 9 }, (_, step) => step / 4 - 1);
const STEP_MS = 5;
const DEAL_OVER_MS = 15_000;

type Point = { readonly x: number; readonly z: number };
/** A card as the table draws it: its pose with its jitter. */
type Drawn = { readonly pose: Pose; readonly jitter: Jitter };

function blockCorners(block: Matrix4): ReadonlyArray<Vector3> {
  return SIGNS.flatMap((x) =>
    SIGNS.flatMap((z) =>
      [0, 1].map((y) =>
        new Vector3(
          (x * CARD_WIDTH) / 2,
          y,
          (z * CARD_LENGTH) / 2,
        ).applyMatrix4(block),
      ),
    ),
  );
}

/** Every corner of a full shoe: the front card's and the block's behind it. */
function shoeCorners(): ReadonlyArray<Vector3> {
  const front = poseMatrix(SHOE_POSE, NO_JITTER);
  const frontCorners = SIGNS.flatMap((x) =>
    SIGNS.flatMap((z) =>
      SIGNS.map((y) =>
        new Vector3(
          (x * CARD_WIDTH) / 2,
          (y * CARD_THICKNESS) / 2,
          (z * CARD_LENGTH) / 2,
        ).applyMatrix4(front),
      ),
    ),
  );
  return [...frontCorners, ...blockCorners(blockMatrix(shoeBlock(SIX_DECKS)))];
}

function rackOutline(): ReadonlyArray<Point> {
  return outline(
    SIGNS.flatMap((x) =>
      [TABLE.chipRack.dealerEndZ, TABLE.chipRack.playerEndZ].map((z) => ({
        x: x * RACK_SIDE_X,
        z,
      })),
    ),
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
      opensAt: null,
    },
    lastRound: null,
    shoe: { remaining: SIX_DECKS, cutCardReached: false },
    deadline: null,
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
    expect(overlaps(outline(shoeCorners()), rackOutline())).toBe(false);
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

/** Every block of a shuffle's cards, piles and in flight, as its corners. */
function shuffledBlocks(): ReadonlyArray<ReadonlyArray<Vector3>> {
  const plan = { leftInShoe: 70, cardCount: SIX_DECKS, inFrontOfCut: 234 };
  return Array.from({ length: shuffleLength(plan) / STEP_MS }, (_, step) =>
    shuffleFrame(plan, step * STEP_MS),
  )
    .flatMap(({ blocks }) => blocks)
    .filter((block) => block !== null)
    .map((block) => blockCorners(blockMatrix(block)));
}

describe("a shuffle's piles", () => {
  const blocks = shuffledBlocks();
  const piles = blocks
    .filter(
      (corners) =>
        Math.min(...corners.map(({ y }) => y)) < TABLE.feltY + PILE_CLEARANCE,
    )
    .map(outline);

  // A hand of five or more is long enough to reach under the pile nearest it.
  it("stand clear of the hands round them, the dealer's up to four cards", () => {
    const touching = [...cardLayout(crowdedCorner())].flatMap(
      ([key, { pose }]) =>
        key !== "shoe" &&
        !PAST_FOUR_DEALER_CARDS.has(key) &&
        piles.some((pile) => overlaps(outline(cardCorners(pose)), pile))
          ? [key]
          : [],
    );

    expect(touching).toEqual([]);
  });

  it("stand clear of the chip rack", () => {
    const rack = rackOutline();

    expect(piles.filter((pile) => overlaps(pile, rack))).toEqual([]);
  });

  it("never pass over the peeker, on the felt or on their way there", () => {
    const peeker = outline(
      SIGNS.flatMap((x) =>
        SIGNS.map((z) => ({
          x: TABLE.peeker.x + (x * TABLE.peeker.width) / 2,
          z: TABLE.peeker.z + (z * TABLE.peeker.depth) / 2,
        })),
      ),
    );

    expect(blocks.filter((block) => overlaps(outline(block), peeker))).toEqual(
      [],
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

/** How far a card's underside stands over a chip's top at its lowest, or Infinity where it isn't over it. */
function clearanceOverChip(card: Drawn, chip: Pose): number {
  const matrix = poseMatrix(card.pose, card.jitter);
  const bow = cardBow(card.pose);
  const heights = CARD_GRID.flatMap((across) =>
    CARD_GRID.flatMap((along) => {
      const x = (across * CARD_WIDTH) / 2;
      const point = new Vector3(
        x,
        bow * bowOffset("H2", x),
        (along * CARD_LENGTH) / 2,
      ).applyMatrix4(matrix);
      return Math.hypot(point.x - chip.x, point.z - chip.z) < CHIP_DIAMETER / 2
        ? [point.y]
        : [];
    }),
  );
  return (
    heights.reduce((low, y) => Math.min(low, y), Infinity) -
    CARD_THICKNESS / 2 -
    (chip.y + CHIP_THICKNESS)
  );
}

/** The lowest a card hit to `seat` passes over first base's insurance, on a bet of `betCents`. */
function lowestOverInsurance(seat: SeatNumber, betCents: number): number {
  const table = messageTable([FIRST_BASE, LAST_BASE], INSURED_SHOE);
  const timeline = createTimeline({ onWake: () => undefined });
  let now = 0;
  const play = (message: TableMessage, look: () => void = () => undefined) => {
    timeline.receive(message, now);
    while (timeline.advance(now)) {
      look();
      now += STEP_MS;
    }
  };
  play(table.snapshot());
  play(table.act({ type: "bet", amountCents: betCents }, FIRST_BASE));
  play(table.act({ type: "bet", amountCents: betCents }, LAST_BASE));
  play(table.act({ type: "insurance", take: true }, FIRST_BASE));
  const insured = table.act({ type: "insurance", take: false }, LAST_BASE);
  play(insured);
  if (seat === LAST_BASE) {
    play(table.act({ type: "stand" }, FIRST_BASE));
  }
  const chips = [...chipLayout(publicView(insured.view))].flatMap(
    ([key, { pose }]) => (key.startsWith("insurance:") ? [pose] : []),
  );
  if (chips.length === 0) {
    throw new Error("First base has no insurance chips to pass over");
  }
  const key: CardKey = seat === FIRST_BASE ? "hand:0:2" : "hand:1:2";
  let lowest = Infinity;
  play(table.act({ type: "hit" }, seat), () => {
    const card = timeline.frameFor(key);
    if (card?.visible) {
      for (const chip of chips) {
        lowest = Math.min(lowest, clearanceOverChip(card, chip));
      }
    }
  });
  return lowest;
}

describe("a card dealt past first base's insurance", () => {
  // Insurance of 10 and 50 credits, one chip each. A taller stack meets the
  // card's lower edge as it lies down out of the shoe.
  it.each(
    [FIRST_BASE, LAST_BASE].flatMap((seat) =>
      [2000, 10_000].map((betCents) => ({ seat, betCents })),
    ),
  )(
    "passes over it on its way to seat $seat, on a bet of $betCents cents",
    ({ seat, betCents }) => {
      expect(lowestOverInsurance(seat, betCents)).toBeGreaterThan(0);
    },
  );
});
