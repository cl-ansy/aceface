import { describe, expect, it } from "vitest";

import type { ClientCard } from "@aceface/engine/blackjack";
import { HIDDEN_CARD } from "@aceface/engine/blackjack";

import { Vector3 } from "three";

import { TABLE } from "@/lib/table";
import {
  bowOffset,
  CARD_REST_Y,
  cardRests,
} from "@/scene/blackjack/pieces/cardRests";
import type { CardRest } from "@/scene/blackjack/pieces/cardRests";
import { CARD_FAN_X, DEALER_FAN_X } from "@/scene/blackjack/pieces/layout";
import {
  JITTER_OFFSET,
  JITTER_YAW,
  NO_JITTER,
} from "@/scene/blackjack/pieces/pose";
import type { Jitter } from "@/scene/blackjack/pieces/pose";
import { poseMatrix } from "@/scene/blackjack/pieces/poseMatrix";
import { FIVE_CARDS } from "@/scene/blackjack/pieces/testing/layouts";
import {
  CARD_LENGTH,
  CARD_THICKNESS,
  CARD_WIDTH,
} from "@/scene/common/meshes/cards";

const SIGNS = [-1, 1] as const;
/** Points across a card, from one edge to the other, as shares of its half size. */
const GRID = Array.from({ length: 17 }, (_, index) => index / 8 - 1);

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
