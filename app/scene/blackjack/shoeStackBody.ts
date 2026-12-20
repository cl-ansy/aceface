import { Matrix4 } from "three";

import {
  SHOE_FLOOR_RISE,
  SHOE_LEAN,
  SHOE_POSE,
} from "@/scene/blackjack/layout";
import { NO_JITTER } from "@/scene/blackjack/pose";
import { poseMatrix } from "@/scene/blackjack/poseMatrix";
import { CARD_THICKNESS } from "@/scene/common/meshes/cards";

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
