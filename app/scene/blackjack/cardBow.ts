import { MAX_CARD_TILT, SHOE_LEAN } from "@/scene/blackjack/layout";
import type { Pose } from "@/scene/blackjack/pose";

/** How level a card standing in the shoe lies: it leans SHOE_LEAN back from upright. */
const SHOE_LEVEL = Math.sin(SHOE_LEAN);
/** How level the most tilted resting card lies. */
const RESTING_LEVEL = Math.cos(MAX_CARD_TILT);

/**
 * How far a card is bowed, from 0, flat, to 1, the model's bow: flat in the
 * shoe, pressed among the cards behind it, and bowing as it lies down, whole
 * by the time it lies as level as a resting card. A card turns only about
 * its long axis, so its roll says how level it lies.
 */
export function cardBow(pose: Pose): number {
  const level = Math.abs(Math.cos(pose.roll));
  const share = Math.min(
    Math.max((level - SHOE_LEVEL) / (RESTING_LEVEL - SHOE_LEVEL), 0),
    1,
  );
  return share * share * (3 - 2 * share);
}
