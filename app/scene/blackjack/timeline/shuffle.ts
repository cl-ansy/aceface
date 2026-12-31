import { TABLE } from "@/lib/table";
import { FACE_DOWN_REST_Y } from "@/scene/blackjack/pieces/cardRests";
import { discardPose, SHOE_POSE } from "@/scene/blackjack/pieces/layout";
import { FACE_DOWN_ROLL, LEVEL_PITCH } from "@/scene/common/meshes/pose";
import type { Pose } from "@/scene/common/meshes/pose";
import {
  CUT_CARD_REVEAL,
  SHOE_FLOOR_SHIFT,
} from "@/scene/blackjack/pieces/shoeStackBody";
import type {
  CardBlock,
  ShoeBody,
} from "@/scene/blackjack/pieces/shoeStackBody";
import { discardEntryPose } from "@/scene/blackjack/timeline/paths";
import { hashSeed, seededRandom } from "@/scene/common/timeline/random";
import {
  SHUFFLE_CUT_MS,
  SHUFFLE_EMPTY_MS,
  SHUFFLE_FALL_MS,
  SHUFFLE_GATHER_DELAY_MS,
  SHUFFLE_GATHER_MS,
  SHUFFLE_RETURN_MS,
  SHUFFLE_RIFFLE_MS,
  SHUFFLE_SPLIT_MS,
  SHUFFLE_SQUARE_MS,
} from "@/scene/blackjack/timeline/timing";
import {
  easeInOutCubic,
  easeInQuad,
  easeOutCubic,
  easeOutQuad,
  lerpPose,
} from "@/scene/common/timeline/tracks";
import type { Easing } from "@/scene/common/timeline/tracks";
import { CARD_THICKNESS, CARD_WIDTH } from "@/scene/common/meshes/cards";

/** From the middle of the spot to either pile, a gap clear of the cards falling between them. */
const PILE_X = CARD_WIDTH + 0.05;
/** How high the discards pass over the rack's chips and the dealer's hand. */
const GATHER_LIFT = 0.6;
/** The shoe's cards rise this much on their way out and back, so the block's corners clear the felt as it turns. */
const SHOE_LIFT = 0.35;
/** The share of the discards' trip they slide straight out of the holder for, until they're clear of its walls. */
const SLIDE_OUT_SHARE = 0.3;
/** A fresh deck comes up from behind the dealer's edge of the table, this far past it and from this far under the felt. */
const FRESH_DECK_Z = TABLE.dealerEdgeZ - 1.5;
const FRESH_DECK_DEPTH = 1;
/** The cards seen falling: enough to read as a riffle, each standing for a packet. */
const FALLING_CARDS = 24;
const FALL_LIFT = 0.12;
/** How far a falling card rolls, its inner edge first. */
const FALL_ROLL = 0.6;
/** The most a riffled card lands out of line, each way. */
const STRAY_OFFSET = 0.07;
const STRAY_YAW = 0.1;
/** How far out the cut card starts, from where it sits. */
const CUT_CARD_TRAVEL = CARD_WIDTH;

const GATHERED_MS = SHUFFLE_GATHER_DELAY_MS + SHUFFLE_GATHER_MS;
const SPLIT_AT_MS = GATHERED_MS + SHUFFLE_SPLIT_MS;
const RIFFLED_MS = SPLIT_AT_MS + SHUFFLE_RIFFLE_MS;
const SQUARED_MS = RIFFLED_MS + SHUFFLE_SQUARE_MS;

export type ShufflePlan = {
  /** What was left in the shoe. */
  readonly leftInShoe: number;
  /** The new shoe. */
  readonly cardCount: number;
  /** The cards in front of the cut card in the new shoe, or null when none goes in. */
  readonly inFrontOfCut: number | null;
  /** The shoe ran out with nothing in the discard holder, so the cards come from off the table. */
  readonly isFreshDeck: boolean;
};

/** The shoe's block, then the two others a riffle needs, each null while it has no cards. */
export type ShuffleFrame = ShoeBody & {
  /** The cards falling between the piles or lying out of line. */
  readonly loose: ReadonlyArray<Pose>;
};

/** The most cards a frame draws besides the shoe's front one: the two other blocks' and the loose ones. */
export const SHUFFLE_CARDS = 2 + FALLING_CARDS;

const linear: Easing = (progress) => progress;

/** How long a shuffle takes at its own pace. */
export function shuffleLength({ inFrontOfCut }: ShufflePlan): number {
  return (
    SQUARED_MS +
    (inFrontOfCut === null ? 0 : SHUFFLE_CUT_MS) +
    SHUFFLE_RETURN_MS
  );
}

function progressOf(
  ms: number,
  startMs: number,
  durationMs: number,
  easing: Easing,
): number {
  return easing(Math.min(Math.max((ms - startMs) / durationMs, 0), 1));
}

/** A rise and fall over a move, `height` at its middle. */
function arc(progress: number, height: number): number {
  return height * Math.sin(Math.PI * progress);
}

function raised(pose: Pose, by: number): Pose {
  return { ...pose, y: pose.y + by };
}

/** The top card of a pile of `cards` standing face down at the spot, `x` along from its middle, on `under` other cards. */
function pileTop(cards: number, x = 0, under = 0): Pose {
  return {
    x: TABLE.shuffleSpot.x + x,
    y: FACE_DOWN_REST_Y + Math.max(under + cards - 1, 0) * CARD_THICKNESS,
    z: TABLE.shuffleSpot.z,
    yaw: 0,
    roll: FACE_DOWN_ROLL,
    pitch: LEVEL_PITCH,
  };
}

function block(front: Pose, cards: number, floorShift = 0): CardBlock | null {
  return cards > 0 ? { front, cards, floorShift } : null;
}

/** Where the cards joining the shoe's last ones set off from, and where they turn to go across the table. */
function joiningPoses(cards: number, isFreshDeck: boolean): [Pose, Pose] {
  if (!isFreshDeck) {
    const pile = discardPose(Math.max(cards, 1));
    return [pile, discardEntryPose(pile)];
  }
  const over = { ...raised(pileTop(cards), GATHER_LIFT), z: FRESH_DECK_Z };
  return [{ ...over, y: TABLE.feltY - FRESH_DECK_DEPTH }, over];
}

/** The shoe's last cards laid on the felt, and the discards coming down on them. */
function gatherFrame(
  { leftInShoe, cardCount, isFreshDeck }: ShufflePlan,
  ms: number,
): ShuffleFrame {
  const emptied = progressOf(ms, 0, SHUFFLE_EMPTY_MS, easeInOutCubic);
  const left = block(
    raised(
      lerpPose(SHOE_POSE, pileTop(leftInShoe), emptied),
      arc(emptied, SHOE_LIFT),
    ),
    leftInShoe,
    SHOE_FLOOR_SHIFT * (1 - emptied),
  );
  const discards = cardCount - leftInShoe;
  const since = progressOf(
    ms,
    SHUFFLE_GATHER_DELAY_MS,
    SHUFFLE_GATHER_MS,
    linear,
  );
  const [from, clear] = joiningPoses(discards, isFreshDeck);
  const out = easeInQuad(Math.min(since / SLIDE_OUT_SHARE, 1));
  const across = easeOutQuad(
    Math.max((since - SLIDE_OUT_SHARE) / (1 - SLIDE_OUT_SHARE), 0),
  );
  const joining = block(
    raised(
      lerpPose(
        lerpPose(from, clear, out),
        pileTop(discards, 0, leftInShoe),
        across,
      ),
      arc(across, GATHER_LIFT),
    ),
    discards,
  );
  return { blocks: [left, joining, null], loose: [], cutCard: null };
}

/** The pile's top half moved off to the right as the rest slides left, then set down. */
function splitFrame({ cardCount }: ShufflePlan, ms: number): ShuffleFrame {
  const top = Math.floor(cardCount / 2);
  const bottom = cardCount - top;
  const apart = progressOf(ms, GATHERED_MS, SHUFFLE_SPLIT_MS, easeOutCubic);
  // The halves are clear of each other once they're a card's width apart.
  const clearAt = CARD_WIDTH / (2 * PILE_X);
  const lowered = Math.max((apart - clearAt) / (1 - clearAt), 0);
  return {
    blocks: [
      block(pileTop(bottom, -PILE_X * apart), bottom),
      block(pileTop(top, PILE_X * apart, bottom * (1 - lowered)), top),
      null,
    ],
    loose: [],
    cutCard: null,
  };
}

const STRAYS = Array.from({ length: FALLING_CARDS }, (_, index) => {
  const random = seededRandom(hashSeed(`shuffle:${index}`));
  const spread = (size: number) => (random() * 2 - 1) * size;
  return {
    x: spread(STRAY_OFFSET),
    z: spread(STRAY_OFFSET),
    yaw: spread(STRAY_YAW),
  };
});

/** Between two falling cards' starts. */
const FALL_STAGGER_MS =
  (SHUFFLE_RIFFLE_MS - SHUFFLE_FALL_MS) / (FALLING_CARDS - 1);

/**
 * The two piles' tops falling by turns into the middle, where they lie out of
 * line until they're squared up.
 */
function riffleFrame({ cardCount }: ShufflePlan, ms: number): ShuffleFrame {
  const fallingMs = SHUFFLE_RIFFLE_MS - SHUFFLE_FALL_MS;
  const top = Math.floor(cardCount / 2);
  const bottom = cardCount - top;
  const leftAt = (atMs: number) =>
    1 - progressOf(atMs, SPLIT_AT_MS, fallingMs, linear);
  const landedAt = (atMs: number) =>
    Math.round(
      cardCount *
        progressOf(atMs, SPLIT_AT_MS + SHUFFLE_FALL_MS, fallingMs, linear),
    );
  const squared = progressOf(ms, RIFFLED_MS, SHUFFLE_SQUARE_MS, easeInOutCubic);
  const loose = STRAYS.flatMap((stray, index) => {
    const startMs = SPLIT_AT_MS + index * FALL_STAGGER_MS;
    if (ms < startMs) {
      return [];
    }
    const side = index % 2 === 0 ? -1 : 1;
    const pile = Math.ceil((side < 0 ? bottom : top) * leftAt(startMs));
    const landing = pileTop(landedAt(startMs + SHUFFLE_FALL_MS));
    const lying = {
      ...landing,
      x: landing.x + stray.x * (1 - squared),
      z: landing.z + stray.z * (1 - squared),
      yaw: stray.yaw * (1 - squared),
    };
    const fallen = progressOf(ms, startMs, SHUFFLE_FALL_MS, easeInQuad);
    const falling = lerpPose(pileTop(pile, side * PILE_X), lying, fallen);
    return [
      {
        ...raised(falling, arc(fallen, FALL_LIFT)),
        roll: falling.roll + arc(fallen, side * FALL_ROLL),
      },
    ];
  });
  const leftBottom = Math.ceil(bottom * leftAt(ms));
  const leftTop = Math.ceil(top * leftAt(ms));
  const landed = landedAt(ms);
  return {
    blocks: [
      block(pileTop(leftBottom, -PILE_X), leftBottom),
      block(pileTop(leftTop, PILE_X), leftTop),
      block(pileTop(landed), landed),
    ],
    loose,
    cutCard: null,
  };
}

/** The squared pile taking the cut card, then going back to stand as the shoe. */
function returnFrame(
  { cardCount, inFrontOfCut }: ShufflePlan,
  ms: number,
): ShuffleFrame {
  const cutMs = inFrontOfCut === null ? 0 : SHUFFLE_CUT_MS;
  const cut = progressOf(ms, SQUARED_MS, SHUFFLE_CUT_MS, easeOutCubic);
  const returned = progressOf(
    ms,
    SQUARED_MS + cutMs,
    SHUFFLE_RETURN_MS,
    easeInOutCubic,
  );
  const shoe: CardBlock = {
    front: raised(
      lerpPose(pileTop(cardCount), SHOE_POSE, returned),
      arc(returned, SHOE_LIFT),
    ),
    cards: cardCount,
    floorShift: SHOE_FLOOR_SHIFT * returned,
  };
  return {
    blocks: [shoe, null, null],
    loose: [],
    cutCard:
      inFrontOfCut === null
        ? null
        : {
            block: shoe,
            cardsInFront: inFrontOfCut,
            reveal: CUT_CARD_REVEAL + CUT_CARD_TRAVEL * (1 - cut),
          },
  };
}

/** A shuffle `ms` in at its own pace, from the old shoe standing to the new one. Nothing in it says what any card is. */
export function shuffleFrame(plan: ShufflePlan, ms: number): ShuffleFrame {
  if (ms < GATHERED_MS) {
    return gatherFrame(plan, ms);
  }
  if (ms < SPLIT_AT_MS) {
    return splitFrame(plan, ms);
  }
  if (ms < SQUARED_MS) {
    return riffleFrame(plan, ms);
  }
  return returnFrame(plan, ms);
}
