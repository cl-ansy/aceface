import { describe, expect, it } from "vitest";
import { Vector3 } from "three";

import { createTableRules } from "@aceface/engine/blackjack";

import { SHOE_FLOOR_RISE, SHOE_POSE } from "@/scene/blackjack/pieces/layout";
import { NO_JITTER } from "@/scene/blackjack/pieces/pose";
import { poseMatrix } from "@/scene/blackjack/pieces/poseMatrix";
import {
  blockMatrix,
  CUT_CARD_REVEAL,
  cutCardMatrix,
  shoeBlock,
  shoeCounts,
} from "@/scene/blackjack/pieces/shoeStackBody";
import { CARD_THICKNESS, CARD_WIDTH } from "@/scene/common/meshes/cards";

const CARDS_BEHIND = 311;
const SIX_DECKS = CARDS_BEHIND + 1;
const FRONT_CARD = poseMatrix(SHOE_POSE, NO_JITTER);
/** Up the card is its -x, so its lower edge is at +x. */
const LOWER_EDGE_X = CARD_WIDTH / 2;

function frontCardPoint(x: number, y: number): Vector3 {
  return new Vector3(x, y, 0).applyMatrix4(FRONT_CARD);
}

function blockPoint(x: number, y: number): Vector3 {
  return new Vector3(x, y, 0).applyMatrix4(blockMatrix(shoeBlock(SIX_DECKS)));
}

/** How many cards deep a point lies behind the front card's centre, along its face. */
function cardsDeep(point: Vector3): number {
  const normal = new Vector3(0, 1, 0).transformDirection(FRONT_CARD);
  return point.clone().sub(frontCardPoint(0, 0)).dot(normal) / CARD_THICKNESS;
}

/** Well under a card, so a count one card off fails. */
const CARD_PRECISION = 6;

describe("blockMatrix", () => {
  it("starts the stack at the front card's face", () => {
    expect(cardsDeep(blockPoint(0, 0))).toBeCloseTo(0.5, CARD_PRECISION);
  });

  it("is a card deep per card behind the front one", () => {
    expect(
      cardsDeep(blockPoint(0, 1)) - cardsDeep(blockPoint(0, 0)),
    ).toBeCloseTo(CARDS_BEHIND, CARD_PRECISION);
  });

  it("runs the cards' lower edges up the shoe's floor", () => {
    const front = frontCardPoint(LOWER_EDGE_X, 0);
    const back = blockPoint(LOWER_EDGE_X, 1);

    const slope =
      (back.y - front.y) / Math.hypot(back.x - front.x, back.z - front.z);

    expect(slope).toBeCloseTo(Math.tan(SHOE_FLOOR_RISE));
  });
});

const CARDS_IN_FRONT_OF_CUT = 234;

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

function cutCardCentre(): Vector3 {
  return new Vector3().setFromMatrixPosition(
    cutCardMatrix({
      block: shoeBlock(SIX_DECKS),
      cardsInFront: CARDS_IN_FRONT_OF_CUT,
      reveal: CUT_CARD_REVEAL,
    }),
  );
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

describe("cutCardMatrix", () => {
  it("puts the cut card behind the cards in front of it", () => {
    expect(cardsDeep(cutCardCentre())).toBeCloseTo(
      CARDS_IN_FRONT_OF_CUT - 0.5,
      CARD_PRECISION,
    );
  });

  it("sticks the cut card up out of the cards round it", () => {
    const seam = (CARDS_IN_FRONT_OF_CUT - 1) / CARDS_BEHIND;
    const cardUp = new Vector3(-1, 0, 0).transformDirection(FRONT_CARD);

    const rise = cutCardCentre().sub(blockPoint(0, seam)).dot(cardUp);

    expect(rise).toBeCloseTo(CUT_CARD_REVEAL);
  });
});
