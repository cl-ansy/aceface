import { Matrix4 } from "three";

import type { PublicView } from "@aceface/engine/blackjack";
import { cutCardPosition } from "@aceface/engine/blackjack";
import { DECK } from "@aceface/engine";

import {
  dealerCards,
  discardPose,
  seatHands,
  SHOE_FLOOR_RISE,
  SHOE_LEAN,
  SHOE_POSE,
} from "@/scene/blackjack/pieces/layout";
import { NO_JITTER } from "@/scene/common/meshes/pose";
import type { Pose } from "@/scene/common/meshes/pose";
import { poseMatrix } from "@/scene/common/meshes/poseMatrix";
import { CARD_THICKNESS, CARD_WIDTH } from "@/scene/common/meshes/cards";

/**
 * Each card sits a card deeper than the one in front and, along the card,
 * this much further toward its top per unit of depth, so the cards' lower
 * edges climb the shoe's floor. Up the card is the card's -x.
 */
export const SHOE_FLOOR_SHIFT = Math.tan(SHOE_LEAN + SHOE_FLOOR_RISE);

/** Cards face to face behind a front one, standing in the shoe or lying in a pile. */
export type CardBlock = {
  readonly front: Pose;
  /** The front card among them. */
  readonly cards: number;
  /** SHOE_FLOOR_SHIFT in the shoe, 0 for a square pile. */
  readonly floorShift: number;
};

/** Where a cut card stands in a block. */
export type CutCardSeat = {
  readonly block: CardBlock;
  /** The front card among them. */
  readonly cardsInFront: number;
  /** How far it sticks out past the cards' top edges. */
  readonly reveal: number;
};

const shear = new Matrix4();
const behindFrontCard = new Matrix4().makeTranslation(0, CARD_THICKNESS / 2, 0);
const depth = new Matrix4();
const cutCardSeat = new Matrix4();
/** How far the cut card sticks up out of the stack, past the cards' top edges. */
export const CUT_CARD_REVEAL = 0.25 * CARD_WIDTH;

function blockFrame({ front, floorShift }: CardBlock, target: Matrix4) {
  // prettier-ignore
  shear.set(
    1, -floorShift, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  );
  return poseMatrix(front, NO_JITTER, target).multiply(shear);
}

/** Stretches a stack mesh's unit block over the cards behind a block's front one, from the front card's face back. */
export function blockMatrix(
  block: CardBlock,
  target: Matrix4 = new Matrix4(),
): Matrix4 {
  return blockFrame(block, target)
    .multiply(behindFrontCard)
    .multiply(depth.makeScale(1, (block.cards - 1) * CARD_THICKNESS, 1));
}

/** The cards standing in the shoe. */
export function shoeBlock(cards: number): CardBlock {
  return { front: SHOE_POSE, cards, floorShift: SHOE_FLOOR_SHIFT };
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
 * How many cards are in the discard holder: what's in neither the shoe nor
 * the round on the table. A shoe that runs out with none there gets a fresh
 * deck, which makes more cards than a full shoe, so it stops at none.
 */
export function discardCount(view: PublicView): number {
  const onTable = seatHands(view).reduce(
    (count, { cards }) => count + cards.length,
    dealerCards(view).length,
  );
  const fullShoe = view.rules.deckCount * DECK.length;
  return Math.max(fullShoe - view.shoe.remaining - onTable, 0);
}

/** The cards in the discard holder. */
export function discardBlock(cards: number): CardBlock | null {
  return cards > 0 ? { front: discardPose(cards), cards, floorShift: 0 } : null;
}

/** Every block of cards on the table and the cut card, for the stack's meshes. */
export type ShoeBody = {
  readonly blocks: ReadonlyArray<CardBlock | null>;
  readonly cutCard: CutCardSeat | null;
};

/** The shoe as it stands between shuffles. */
export function standingShoe(view: ShoeView | null): ShoeBody {
  const { behindFront, inFrontOfCut } = shoeCounts(view);
  const block = shoeBlock(behindFront + 1);
  return {
    blocks: [block],
    cutCard:
      inFrontOfCut === null
        ? null
        : { block, cardsInFront: inFrontOfCut, reveal: CUT_CARD_REVEAL },
  };
}

/** The cut card behind the cards in front of it, sticking out of the block. Up the card is its -x. */
export function cutCardMatrix(
  { block, cardsInFront, reveal }: CutCardSeat,
  target: Matrix4 = new Matrix4(),
): Matrix4 {
  const seam = cardsInFront * CARD_THICKNESS - CARD_THICKNESS / 2;
  return blockFrame(block, target).multiply(
    cutCardSeat.makeTranslation(-reveal, seam, 0),
  );
}
