import { Matrix4 } from "three";

import type { PublicView } from "@aceface/engine/blackjack";
import { cutCardPosition } from "@aceface/engine/blackjack";
import { DECK } from "@aceface/engine";

import {
  SHOE_FLOOR_RISE,
  SHOE_LEAN,
  SHOE_POSE,
} from "@/scene/blackjack/layout";
import { NO_JITTER } from "@/scene/blackjack/pose";
import { poseMatrix } from "@/scene/blackjack/poseMatrix";
import { CARD_THICKNESS, CARD_WIDTH } from "@/scene/common/meshes/cards";

const FRONT_CARD = poseMatrix(SHOE_POSE, NO_JITTER);
/**
 * Each card sits a card deeper than the one in front and, along the card,
 * this much further toward its top per unit of depth, so the cards' lower
 * edges climb the shoe's floor. Up the card is the card's -x.
 */
const FLOOR_SHIFT = Math.tan(SHOE_LEAN + SHOE_FLOOR_RISE);
// prettier-ignore
const FLOOR_SHEAR = new Matrix4().set(
  1, -FLOOR_SHIFT, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, 0, 0, 1,
);
const behindFrontCard = new Matrix4().makeTranslation(0, CARD_THICKNESS / 2, 0);
const depth = new Matrix4();
const cutCardSeat = new Matrix4();
/** How far the cut card sticks up out of the stack, past the cards' top edges. */
export const CUT_CARD_REVEAL = 0.25 * CARD_WIDTH;

/**
 * Stretches the stack mesh's unit block over the cards behind the shoe's
 * front one, from the front card's face back, along the shoe's floor.
 */
export function shoeStackMatrix(
  cardsBehind: number,
  target: Matrix4 = new Matrix4(),
): Matrix4 {
  return target
    .copy(FRONT_CARD)
    .multiply(FLOOR_SHEAR)
    .multiply(behindFrontCard)
    .multiply(depth.makeScale(1, cardsBehind * CARD_THICKNESS, 1));
}

/**
 * How many cards lie between the cut card and the back of the shoe, or null
 * once it's out. While it's in, the shoe is full: only a shoe dealt past the
 * cut can run out and be refilled mid-round, so the count follows from the
 * rules.
 */
function cardsUnderCut(view: ShoeView): number | null {
  if (view.shoe.cutCardReached) {
    return null;
  }
  return view.rules.deckCount * DECK.length - cutCardPosition(view.rules);
}

type ShoeView = Pick<PublicView, "rules" | "shoe">;

export type ShoeCounts = {
  /** The cards in the block, behind the shoe's front card. */
  readonly behindFront: number;
  /** The cards in front of the cut card, the front one among them, or null with no cut card to show. */
  readonly inFrontOfCut: number | null;
};

/**
 * What the shoe holds for the display. A table that hasn't loaded its first
 * shuffle holds no cards but hasn't reached its cut card either, so the cut
 * card shows only while there are as many cards as sit behind it.
 */
export function shoeCounts(view: ShoeView | null): ShoeCounts {
  if (view === null) {
    return { behindFront: 0, inFrontOfCut: null };
  }
  const { remaining } = view.shoe;
  const under = cardsUnderCut(view);
  return {
    behindFront: Math.max(remaining - 1, 0),
    inFrontOfCut:
      under === null || remaining < under ? null : remaining - under,
  };
}

/**
 * The cut card behind `cardsInFront` cards, the front one among them,
 * sticking up out of the stack. Up the card is its -x.
 */
export function cutCardMatrix(
  cardsInFront: number,
  target: Matrix4 = new Matrix4(),
): Matrix4 {
  const seam = cardsInFront * CARD_THICKNESS - CARD_THICKNESS / 2;
  return target
    .copy(FRONT_CARD)
    .multiply(FLOOR_SHEAR)
    .multiply(cutCardSeat.makeTranslation(-CUT_CARD_REVEAL, seam, 0));
}
