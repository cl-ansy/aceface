import { describe, expect, it } from "vitest";
import { Vector3 } from "three";

import { createTableRules } from "@game/blackjack/rules";

import { SHOE_FLOOR_RISE, SHOE_POSE } from "@/scene/blackjack/layout";
import { NO_JITTER } from "@/scene/blackjack/pose";
import { poseMatrix } from "@/scene/blackjack/poseMatrix";
import {
  cardsUnderCut,
  CUT_CARD_REVEAL,
  cutCardMatrix,
  shoeStackMatrix,
} from "@/scene/blackjack/shoeStackBody";
import { CARD_THICKNESS, CARD_WIDTH } from "@/scene/common/meshes/cards";

const CARDS_BEHIND = 311;
const FRONT_CARD = poseMatrix(SHOE_POSE, NO_JITTER);
/** Up the card is its -x, so its lower edge is at +x. */
const LOWER_EDGE_X = CARD_WIDTH / 2;

function frontCardPoint(x: number, y: number): Vector3 {
  return new Vector3(x, y, 0).applyMatrix4(FRONT_CARD);
}

function blockPoint(x: number, y: number): Vector3 {
  return new Vector3(x, y, 0).applyMatrix4(shoeStackMatrix(CARDS_BEHIND));
}

/** How far a point lies behind the front card's centre, along its face. */
function depthOf(point: Vector3): number {
  const normal = new Vector3(0, 1, 0).transformDirection(FRONT_CARD);
  return point.clone().sub(frontCardPoint(0, 0)).dot(normal);
}

describe("shoeStackMatrix", () => {
  it("starts the stack at the front card's face", () => {
    expect(depthOf(blockPoint(0, 0))).toBeCloseTo(CARD_THICKNESS / 2);
  });

  it("is a card deep per card behind the front one", () => {
    expect(depthOf(blockPoint(0, 1)) - depthOf(blockPoint(0, 0))).toBeCloseTo(
      CARDS_BEHIND * CARD_THICKNESS,
    );
  });

  it("runs the cards' lower edges up the shoe's floor", () => {
    const front = frontCardPoint(LOWER_EDGE_X, 0);
    const back = blockPoint(LOWER_EDGE_X, 1);

    const slope =
      (back.y - front.y) / Math.hypot(back.x - front.x, back.z - front.z);

    expect(slope).toBeCloseTo(Math.tan(SHOE_FLOOR_RISE));
  });
});

const SIX_DECKS = CARDS_BEHIND + 1;
const CARDS_IN_FRONT_OF_CUT = 234;

function shoeWith(penetration: number, cutCardReached = false) {
  return {
    rules: createTableRules({ deckCount: 6, penetration }),
    shoe: { remaining: SIX_DECKS, cutCardReached },
  };
}

function cutCardCentre(): Vector3 {
  return new Vector3().setFromMatrixPosition(
    cutCardMatrix(CARDS_IN_FRONT_OF_CUT),
  );
}

describe("cardsUnderCut", () => {
  it("puts a quarter of a 0.75 penetration shoe behind the cut card", () => {
    expect(cardsUnderCut(shoeWith(0.75))).toBe(78);
  });

  it("puts half of a 0.5 penetration shoe behind the cut card", () => {
    expect(cardsUnderCut(shoeWith(0.5))).toBe(156);
  });

  it("has no cut card once it's reached", () => {
    expect(cardsUnderCut(shoeWith(0.75, true))).toBeNull();
  });
});

describe("cutCardMatrix", () => {
  it("puts the cut card behind the cards in front of it", () => {
    expect(depthOf(cutCardCentre())).toBeCloseTo(
      (CARDS_IN_FRONT_OF_CUT - 0.5) * CARD_THICKNESS,
    );
  });

  it("sticks the cut card up out of the cards round it", () => {
    const seam = (CARDS_IN_FRONT_OF_CUT - 1) / CARDS_BEHIND;
    const cardUp = new Vector3(-1, 0, 0).transformDirection(FRONT_CARD);

    const rise = cutCardCentre().sub(blockPoint(0, seam)).dot(cardUp);

    expect(rise).toBeCloseTo(CUT_CARD_REVEAL);
  });
});
