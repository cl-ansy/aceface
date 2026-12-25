import { describe, expect, it } from "vitest";

import type {
  ClientCard,
  PublicView,
  SeatNumber,
  RoundSummary,
  HandView,
  RoundView,
} from "@aceface/engine/blackjack";
import { createTableRules, SEAT_NUMBERS } from "@aceface/engine/blackjack";
import type { CardName } from "@aceface/engine";
import { HIDDEN_CARD } from "@aceface/engine/blackjack";

import { PerspectiveCamera, Vector3 } from "three";

import { CHIP_DENOMINATIONS } from "@/lib/chips";
import { TABLE } from "@/lib/table";
import {
  LARGE_VIEWPORT_MIN_HEIGHT_REM,
  LARGE_VIEWPORT_MIN_WIDTH_REM,
} from "@/lib/viewport";
import {
  cardAreas,
  handAnchors,
  seatHomeAzimuth,
} from "@/scene/blackjack/anchors";
import {
  bowOffset,
  CARD_REST_Y,
  cardRests,
  FACE_DOWN_BOW,
} from "@/scene/blackjack/cardRests";
import type { CardRest } from "@/scene/blackjack/cardRests";
import { MAX_PURSE_COLUMN } from "@/scene/blackjack/purse";
import type { CardKey, ChipKey, PieceTarget } from "@/scene/blackjack/layout";
import {
  CARD_FAN_X,
  cardLayout,
  chipIndex,
  chipLayout,
  chipSeat,
  DEALER_FAN_X,
  insuranceChipKey,
  purseChipKey,
  SHOE_POSE,
  stackChipKey,
} from "@/scene/blackjack/layout";
import {
  FACE_UP_ROLL,
  isFaceDown,
  JITTER_OFFSET,
  JITTER_YAW,
  NO_JITTER,
} from "@/scene/blackjack/pose";
import type { Jitter, Pose } from "@/scene/blackjack/pose";
import {
  BACK_LAYER,
  CARD_BOW,
  CARD_LENGTH,
  CARD_THICKNESS,
  CARD_WIDTH,
} from "@/scene/common/meshes/cards";
import { poseMatrix } from "@/scene/blackjack/poseMatrix";
import { RACK_PLACES, rackFloat, trayPose } from "@/scene/blackjack/rack";
import {
  AZIMUTH_LIMIT,
  cameraPosition,
  DEFAULT_AZIMUTH,
  orbitPose,
  START_DISTANCE,
  START_POLAR,
} from "@/scene/common/cameras/orbit";
import { CHIP_DIAMETER, CHIP_THICKNESS } from "@/scene/common/meshes/chipModel";

// The rank and suit printed in a card's top-left corner, measured off the
// card art: 13% of its width and 24% of its length, with a little margin.
const CORNER_INDEX = { width: 0.11, length: 0.27 } as const;
const FIVE_CARDS: ReadonlyArray<CardName> = ["H2", "S3", "D4", "C5", "H6"];
const SIGNS = [-1, 1] as const;
/** Points across a card, from one edge to the other, as shares of its half size. */
const GRID = Array.from({ length: 17 }, (_, index) => index / 8 - 1);

type Rect = {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly halfWidth: number;
  readonly halfLength: number;
};

function axes(rect: Rect): ReadonlyArray<readonly [number, number]> {
  const cos = Math.cos(rect.yaw);
  const sin = Math.sin(rect.yaw);
  return [
    [cos, -sin],
    [sin, cos],
  ];
}

function corners(rect: Rect): ReadonlyArray<readonly [number, number]> {
  const [across, along] = axes(rect);
  if (!across || !along) {
    throw new Error("A rect has two axes");
  }
  return [-1, 1].flatMap((i) =>
    [-1, 1].map(
      (j) =>
        [
          rect.x +
            i * rect.halfWidth * across[0] +
            j * rect.halfLength * along[0],
          rect.z +
            i * rect.halfWidth * across[1] +
            j * rect.halfLength * along[1],
        ] as const,
    ),
  );
}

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

function footprint({ pose }: PieceTarget): Rect {
  return {
    x: pose.x,
    z: pose.z,
    yaw: pose.yaw,
    halfWidth: CARD_WIDTH / 2,
    halfLength: CARD_LENGTH / 2,
  };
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

function hand(
  id: number,
  seat: SeatNumber,
  cards: ReadonlyArray<CardName>,
): HandView {
  return {
    id,
    seat,
    cards,
    betCents: 1000,
    fromSplit: false,
    doubled: false,
    status: "stood",
    settlement: null,
  };
}

function viewWith(round: Partial<RoundView>): PublicView {
  return {
    seq: 1,
    rules: createTableRules({}),
    phase: "playing",
    seats: {},
    round: {
      dealer: ["S9", "hidden"],
      holeCardRevealed: false,
      hands: [],
      insurance: [],
      departedSeats: [],
      opensAt: null,
      ...round,
    },
    lastRound: null,
    shoe: { remaining: 300, cutCardReached: false },
    deadline: null,
  };
}

function handTargets(
  layout: ReadonlyMap<CardKey, PieceTarget>,
  handId: number,
): Array<PieceTarget> {
  return [...layout].flatMap(([key, target]) =>
    key.startsWith(`hand:${handId}:`) ? [target] : [],
  );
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

/** Every way two cards' jitters can lie at their extremes. */
function extremeJitterPairs(): ReadonlyArray<readonly [Jitter, Jitter]> {
  const extremes = SIGNS.flatMap((x) =>
    SIGNS.flatMap((z) =>
      SIGNS.map((yaw) => ({
        x: x * JITTER_OFFSET,
        z: z * JITTER_OFFSET,
        yaw: yaw * JITTER_YAW,
      })),
    ),
  );
  return extremes.flatMap((below) =>
    extremes.map((above) => [below, above] as const),
  );
}

function restMatrix(rest: CardRest, x: number, jitter: Jitter) {
  return poseMatrix(
    { x, y: rest.rise, z: 0, yaw: 0, roll: rest.tilt, pitch: 0 },
    jitter,
  );
}

/**
 * How far the upper card's bowed underside sits over the lower's bowed top
 * at its lowest, where they overlap, each at its rest and jittered.
 */
function lowestClearance(
  [below, above]: readonly [ClientCard, ClientCard],
  [belowRest, aboveRest]: readonly [CardRest, CardRest],
  fanX: number,
  [belowJitter, aboveJitter]: readonly [Jitter, Jitter],
): number {
  const aboveFrame = restMatrix(aboveRest, fanX, aboveJitter);
  const intoBelow = restMatrix(belowRest, 0, belowJitter).invert();
  const clearances = GRID.flatMap((u) =>
    GRID.map((v) => {
      const x = (u * CARD_WIDTH) / 2;
      const underside = new Vector3(
        x,
        bowOffset(above, x) - CARD_THICKNESS / 2,
        (v * CARD_LENGTH) / 2,
      )
        .applyMatrix4(aboveFrame)
        .applyMatrix4(intoBelow);
      const over =
        Math.abs(underside.x) <= CARD_WIDTH / 2 &&
        Math.abs(underside.z) <= CARD_LENGTH / 2;
      return over
        ? underside.y - (bowOffset(below, underside.x) + CARD_THICKNESS / 2)
        : Infinity;
    }),
  );
  return Math.min(...clearances);
}

/** A resting card's lowest point over the felt. */
function heightOverFelt(card: ClientCard, rest: CardRest): number {
  const matrix = poseMatrix(
    {
      x: 0,
      y: CARD_REST_Y + rest.rise,
      z: 0,
      yaw: 0,
      roll: rest.tilt,
      pitch: 0,
    },
    NO_JITTER,
  );
  const lowest = Math.min(
    ...GRID.map(
      (u) =>
        new Vector3(
          (u * CARD_WIDTH) / 2,
          bowOffset(card, (u * CARD_WIDTH) / 2) - CARD_THICKNESS / 2,
          0,
        ).applyMatrix4(matrix).y,
    ),
  );
  return lowest - TABLE.feltY;
}

const FANNED_HANDS = [
  ["a player's five cards", FIVE_CARDS, CARD_FAN_X],
  ["the dealer's upcard and hole card", ["H2", HIDDEN_CARD], DEALER_FAN_X],
  ["a hole card under an upcard", [HIDDEN_CARD, "H2"], DEALER_FAN_X],
] as const;
// A card on the felt sits a hair over it: within a fifth of a millimetre.
const ON_FELT = 0.002;

/** The least and greatest x, then z, of these points. */
function extent(points: ReadonlyArray<readonly [number, number]>) {
  const xs = points.map(([x]) => x);
  const zs = points.map(([, z]) => z);
  return [xs, zs].flatMap((values) => [
    Math.min(...values),
    Math.max(...values),
  ]);
}

describe("cardAreas", () => {
  it("reaches the edges of a split seat's cards", () => {
    const view = viewWith({
      hands: [hand(0, 1, ["H2", "S3"]), hand(1, 1, FIVE_CARDS)],
    });
    const cards = [0, 1].flatMap((id) => handTargets(cardLayout(view), id));

    const [area = []] = cardAreas(view);

    const reached = extent(area.map(({ x, z }) => [x, z] as const));
    extent(cards.map(footprint).flatMap(corners)).forEach((edge, index) => {
      expect(reached[index]).toBeCloseTo(edge);
    });
  });
});

describe("cardRests", () => {
  it("lays a hand's first card flat on the felt", () => {
    expect(cardRests(["H2"], CARD_FAN_X)).toEqual([{ rise: 0, tilt: 0 }]);
  });

  it("tilts a fanned card's free edge down", () => {
    const [, second] = cardRests(["H2", "S3"], CARD_FAN_X);

    expect(second?.tilt).toBeLessThan(0);
  });

  it.each(FANNED_HANDS)(
    "rests the free edge of each of %s on the felt",
    (_, cards, fanX) => {
      const rests = cardRests(cards, fanX);

      const heights = cards.map((card, index) =>
        heightOverFelt(card, rests[index] ?? { rise: 0, tilt: 0 }),
      );

      expect(heights.every((height) => height >= 0 && height < ON_FELT)).toBe(
        true,
      );
    },
  );

  it.each(FANNED_HANDS)(
    "keeps %s from crossing, however they're jittered",
    (_, cards, fanX) => {
      const rests = cardRests(cards, fanX);

      const lowest = Math.min(
        ...cards.slice(1).flatMap((above, index) => {
          const below = cards[index] ?? above;
          const pair = [
            rests[index] ?? { rise: 0, tilt: 0 },
            rests[index + 1] ?? { rise: 0, tilt: 0 },
          ] as const;
          return extremeJitterPairs().map((jitters) =>
            lowestClearance([below, above], pair, fanX, jitters),
          );
        }),
      );

      expect(lowest).toBeGreaterThanOrEqual(0);
    },
  );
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
// Rim points pass through a float32 matrix.
const RIM_EPSILON = 1e-5;

const RIM_SAMPLES = 32;

/** The rack's floor line, as distance along it from the dealer's end. */
function floorLine() {
  const { dealerEndZ, playerEndZ, dealerEndFloorY, playerEndFloorY } =
    TABLE.chipRack;
  const length = Math.hypot(
    playerEndZ - dealerEndZ,
    playerEndFloorY - dealerEndFloorY,
  );
  const alongZ = (playerEndZ - dealerEndZ) / length;
  const alongY = (playerEndFloorY - dealerEndFloorY) / length;
  return {
    length,
    along: (pose: Pose) =>
      (pose.z - dealerEndZ) * alongZ + (pose.y - dealerEndFloorY) * alongY,
    heightAt: (z: number) =>
      dealerEndFloorY +
      ((z - dealerEndZ) * (playerEndFloorY - dealerEndFloorY)) /
        (playerEndZ - dealerEndZ),
  };
}

/** The cosine of the most a rack chip leans, along its trough's sloping floor. */
const UPRIGHT_MIN = 0.95;

/** Points round both faces' rims of a chip standing at `pose`. */
function rimPoints(pose: Pose): ReadonlyArray<Vector3> {
  const matrix = poseMatrix(pose, NO_JITTER);
  return [0, CHIP_THICKNESS].flatMap((height) =>
    Array.from({ length: RIM_SAMPLES }, (_, index) => {
      const angle = (index / RIM_SAMPLES) * 2 * Math.PI;
      return new Vector3(
        (CHIP_DIAMETER / 2) * Math.cos(angle),
        height,
        (CHIP_DIAMETER / 2) * Math.sin(angle),
      ).applyMatrix4(matrix);
    }),
  );
}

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

describe("rackFloat", () => {
  it("stands every chip over a trough's centre", () => {
    const offCentre = rackFloat().filter(
      ({ pose }) =>
        !TABLE.chipRack.troughXs.some((x) => Math.abs(pose.x - x) < EPSILON),
    );

    expect(offCentre).toEqual([]);
  });

  it("keeps every chip between its trough's ends", () => {
    const { along, length } = floorLine();

    const outside = rackFloat().filter(
      ({ pose }) =>
        along(pose) < -EPSILON ||
        along(pose) + CHIP_THICKNESS > length + EPSILON,
    );

    expect(outside).toEqual([]);
  });

  it("keeps chips in a trough at least a chip's thickness apart", () => {
    const { along } = floorLine();
    const byTrough = Map.groupBy(rackFloat(), ({ pose }) => pose.x);

    const crowded = [...byTrough.values()].filter((chips) => {
      const places = chips
        .map(({ pose }) => along(pose))
        .toSorted((a, b) => a - b);
      return places.some(
        (place, index) =>
          index > 0 &&
          place - (places[index - 1] ?? 0) < CHIP_THICKNESS - EPSILON,
      );
    });

    expect(crowded).toEqual([]);
  });

  it("sits no chip below its trough's floor", () => {
    const { heightAt } = floorLine();

    const sunk = rackFloat().filter(({ pose }) =>
      rimPoints(pose).some(
        (point) => point.y < heightAt(point.z) - RIM_EPSILON,
      ),
    );

    expect(sunk).toEqual([]);
  });

  it("stands every chip on its trough's floor", () => {
    const { heightAt } = floorLine();

    const floating = rackFloat().filter(
      ({ pose }) =>
        Math.min(
          ...rimPoints(pose).map((point) => point.y - heightAt(point.z)),
        ) > RIM_EPSILON,
    );

    expect(floating).toEqual([]);
  });

  // The mark on a chip's face reads upright with the chip's -z up.
  it("stands every chip with its mark upright", () => {
    const turned = rackFloat().filter(({ pose }) => {
      const markUp = new Vector3(0, 0, -1).transformDirection(
        poseMatrix(pose, NO_JITTER),
      );
      return markUp.y < UPRIGHT_MIN;
    });

    expect(turned).toEqual([]);
  });

  it("turns every chip's face to the players", () => {
    const away = rackFloat().filter(({ pose }) => {
      const face = new Vector3(0, 1, 0).transformDirection(
        poseMatrix(pose, NO_JITTER),
      );
      return face.z < UPRIGHT_MIN;
    });

    expect(away).toEqual([]);
  });
});

describe("trayPose", () => {
  it("leaves room in the trough for a whole stack coming in", () => {
    const { along, length } = floorLine();

    const overflowing = CHIP_DENOMINATIONS.filter(
      (denomination) =>
        along(trayPose(denomination, RACK_PLACES - 1)) + CHIP_THICKNESS >
        length + EPSILON,
    );

    expect(overflowing).toEqual([]);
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

describe("handAnchors", () => {
  it("gives each hand a badge anchor and the dealer one", () => {
    const view = viewWith({
      hands: [
        ...SEAT_NUMBERS.map((seat) => hand(seat - 1, seat, ["H2", "S3"])),
        hand(7, 4, ["D4", "C5"]),
      ],
    });

    const keys = [...handAnchors(view).keys()].filter(
      (key) => key === "dealer" || key.startsWith("hand:"),
    );

    expect(keys.toSorted()).toEqual(
      [
        "dealer",
        ...[0, 1, 2, 3, 4, 5, 6, 7].map((id) => `hand:${id}`),
      ].toSorted(),
    );
  });

  it("gives each hand an amount anchor", () => {
    const view = viewWith({
      hands: [hand(0, 4, ["H8", "S3"]), hand(1, 5, ["D8", "C5"])],
    });

    const keys = [...handAnchors(view).keys()].filter((key) =>
      key.startsWith("amount:"),
    );

    expect(keys.toSorted()).toEqual(["amount:0", "amount:1"]);
  });

  it("puts a hand's amount on the far side of its bet from its badge", () => {
    const view = viewWith({ hands: [hand(0, 4, ["H8", "S3"])] });
    const anchors = handAnchors(view);
    const badge = anchors.get("hand:0");
    const amount = anchors.get("amount:0");
    const stack = chipLayout(view).get(stackChipKey(4, 0, 0));
    if (!badge || !amount || !stack) {
      throw new Error("Missing anchor or stack");
    }
    const toStack = (point: { x: number; z: number }) =>
      Math.hypot(point.x - stack.pose.x, point.z - stack.pose.z);

    expect(toStack(amount)).toBeLessThan(toStack(badge));
  });

  it("keeps split hands' anchors at one seat a hand apart", () => {
    const view = viewWith({
      hands: [
        hand(0, 4, ["H8", "S3"]),
        hand(1, 4, ["D8", "C5"]),
        hand(2, 4, ["S8", "C9"]),
      ],
    });
    const anchors = handAnchors(view);
    const points = [0, 1, 2].map((id) => anchors.get(`hand:${id}`));

    const gaps = points.slice(1).map((point, index) => {
      const before = points[index];
      if (!point || !before) {
        throw new Error("Missing anchor");
      }
      return Math.hypot(point.x - before.x, point.z - before.z);
    });

    expect(Math.min(...gaps)).toBeGreaterThan(CARD_WIDTH);
  });

  it("keeps a hand's anchor from its round to the round's summary", () => {
    const round = viewWith({ hands: [hand(5, 2, ["H9", "S8"])] });
    const summary: RoundSummary = {
      dealer: ["S9", "C7"],
      hands: [
        {
          seat: 2,
          hand: 5,
          cards: ["H9", "S8"],
          betCents: 1000,
          doubled: false,
          natural: false,
          result: "win",
          netCents: 1000,
        },
      ],
      insurance: [],
      departedSeats: [],
    };
    const over: PublicView = { ...round, round: null, lastRound: summary };

    expect(handAnchors(over).get("hand:5")).toEqual(
      handAnchors(round).get("hand:5"),
    );
  });

  it("puts an anchor in each empty seat's box", () => {
    const view: PublicView = {
      ...viewWith({}),
      seats: { 3: { balanceCents: 1000, betCents: null, satOut: false } },
    };

    const keys = [...handAnchors(view).keys()].filter((key) =>
      key.startsWith("sit:"),
    );

    expect(keys).toEqual([
      "sit:1",
      "sit:2",
      "sit:4",
      "sit:5",
      "sit:6",
      "sit:7",
    ]);
  });

  it("puts an empty seat's anchor in the middle of its box", () => {
    const { x, z } = TABLE.bettingBoxes[4]!;

    expect(handAnchors(viewWith({})).get("sit:5")).toMatchObject({ x, z });
  });

  it("puts an empty seat's anchor on the amount tag of a hand still lying there", () => {
    const anchors = handAnchors(
      viewWith({ hands: [hand(0, 6, ["H8", "S3"])] }),
    );

    expect(anchors.get("sit:6")).toEqual(anchors.get("amount:0"));
  });

  it("puts an empty seat's anchor on the split hand's tag nearest the players", () => {
    const anchors = handAnchors(
      viewWith({
        hands: [hand(0, 1, ["H8", "S3"]), hand(1, 1, ["D8", "C5"])],
      }),
    );
    const tags = [anchors.get("amount:0")!, anchors.get("amount:1")!];

    expect(anchors.get("sit:1")?.z).toBe(Math.max(...tags.map(({ z }) => z)));
  });

  it("puts a name anchor at each taken seat, with no hand in a round", () => {
    const view: PublicView = {
      ...viewWith({}),
      seats: { 3: { balanceCents: 1000, betCents: null, satOut: false } },
    };

    const keys = [...handAnchors(view).keys()].filter((key) =>
      key.startsWith("name:"),
    );

    expect(keys).toEqual(["name:3"]);
  });

  it("leaves the dealer out before any card is dealt", () => {
    const view = viewWith({ dealer: [] });

    expect(handAnchors(view).has("dealer")).toBe(false);
  });
});

describe("seatHomeAzimuth", () => {
  const SEAT_3 = 3;
  const SEAT_3_BOX = TABLE.bettingBoxes[SEAT_3 - 1]!;

  it("opens seat 3 behind its box, on the line out from the rail centre", () => {
    const { position } = orbitPose(
      seatHomeAzimuth(SEAT_3),
      START_DISTANCE.large,
    );
    const toBox = {
      x: SEAT_3_BOX.x - TABLE.railCentre.x,
      z: SEAT_3_BOX.z - TABLE.railCentre.z,
    };
    const toCamera = {
      x: position.x - TABLE.railCentre.x,
      z: position.z - TABLE.railCentre.z,
    };

    expect(toBox.x * toCamera.z - toBox.z * toCamera.x).toBeCloseTo(0);
    expect(toBox.x * toCamera.x + toBox.z * toCamera.z).toBeGreaterThan(0);
  });

  it("opens a spectator on the centre seat's view", () => {
    expect(seatHomeAzimuth(null)).toBe(DEFAULT_AZIMUTH);
  });

  it.each(SEAT_NUMBERS)("opens seat %i inside the azimuth limits", (seat) => {
    expect(Math.abs(seatHomeAzimuth(seat))).toBeLessThan(AZIMUTH_LIMIT);
  });
});

type Viewport = { readonly width: number; readonly height: number };

const PX_PER_REM = 16;
const SHORTEST_LARGE_VIEWPORT: Viewport = {
  width: LARGE_VIEWPORT_MIN_WIDTH_REM * PX_PER_REM,
  height: LARGE_VIEWPORT_MIN_HEIGHT_REM * PX_PER_REM,
};
const LAPTOP: Viewport = { width: 1280, height: 720 };
const PHONE: Viewport = { width: 390, height: 844 };
// The bottom bar's band, from the canvas's bottom to the top of the side
// actions over it: 12 px, the 60 px keys and 8 px, then 44 px and an 8 px gap.
// A phone's keys are 56 px.
const BOTTOM_BAR_HEIGHT = 132;
const PHONE_BOTTOM_BAR_HEIGHT = 128;

function seatedAt(seat: SeatNumber): PublicView {
  return {
    ...viewWith({}),
    seats: {
      [seat]: {
        balanceCents: THOUSAND_CREDITS_CENTS,
        betCents: null,
        satOut: false,
      },
    },
  };
}

/** The seat's start view as camera-controls builds it: turned to the target from the pose, then moved by the focal offset. */
function startView(
  seat: SeatNumber,
  distance: number,
  viewport: Viewport,
): PerspectiveCamera {
  const azimuth = seatHomeAzimuth(seat);
  const camera = new PerspectiveCamera(
    50,
    viewport.width / viewport.height,
    0.5,
    100,
  );
  const { position, target } = orbitPose(azimuth, distance);
  camera.position.copy(position);
  camera.lookAt(target);
  camera.position.copy(cameraPosition(distance, START_POLAR, azimuth));
  camera.updateMatrixWorld();
  return camera;
}

/** How far down the canvas, in CSS pixels, the lowest edge of the top chip of the seat's starting purse draws. */
function purseTopChipBottom(
  seat: SeatNumber,
  distance: number,
  viewport: Viewport,
): number {
  const camera = startView(seat, distance, viewport);
  const purseChips = [...chipLayout(seatedAt(seat))].flatMap(
    ([key, { pose }]) => (key.startsWith(`purse:${seat}:`) ? [pose] : []),
  );
  const topY = Math.max(...purseChips.map((pose) => pose.y));
  const topChips = purseChips.filter((pose) => pose.y === topY);
  const rimYs = topChips.flatMap((pose) =>
    rimPoints(pose).map(
      (point) => ((1 - point.clone().project(camera).y) / 2) * viewport.height,
    ),
  );
  return Math.max(...rimYs);
}

describe("the start view", () => {
  it.each(SEAT_NUMBERS)(
    "keeps the top of seat %i's purse above the bottom bar from the large start on the shortest large screen",
    (seat) => {
      expect(
        purseTopChipBottom(seat, START_DISTANCE.large, SHORTEST_LARGE_VIEWPORT),
      ).toBeLessThan(SHORTEST_LARGE_VIEWPORT.height - BOTTOM_BAR_HEIGHT);
    },
  );

  it.each(SEAT_NUMBERS)(
    "keeps the top of seat %i's purse above the bottom bar from the small start at 1280x720",
    (seat) => {
      expect(
        purseTopChipBottom(seat, START_DISTANCE.small, LAPTOP),
      ).toBeLessThan(LAPTOP.height - BOTTOM_BAR_HEIGHT);
    },
  );

  it.each(SEAT_NUMBERS)(
    "keeps the top of seat %i's purse above the bottom bar from the small start on a phone",
    (seat) => {
      expect(
        purseTopChipBottom(seat, START_DISTANCE.small, PHONE),
      ).toBeLessThan(PHONE.height - PHONE_BOTTOM_BAR_HEIGHT);
    },
  );
});
