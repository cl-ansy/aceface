import { HOLE_CARD_INDEX } from "@aceface/engine/blackjack";

import {
  dealerCardKey,
  discardPose,
  isChipKey,
  pieceOf,
  SHOE_POSE,
} from "@/scene/blackjack/pieces/layout";
import type { PieceKey } from "@/scene/blackjack/pieces/layout";
import { isFaceDown } from "@/scene/common/meshes/pose";
import type { PieceTarget, SoundCue } from "@/scene/common/timeline/moves";
import type { Move } from "@/scene/blackjack/timeline/moves";
import type { JitterIn } from "@/scene/common/timeline/moves";
import {
  dealPath,
  revealPath,
  peekPath,
  collectPath,
  slidePath,
  stayPut,
} from "@/scene/blackjack/timeline/paths";
import {
  CARD_TAP_MS,
  CHIP_MS,
  COLLECT_STAGGER_MS,
  DEAL_DRAW_MS,
  DEAL_MS,
  DEAL_PULL_MS,
  DEAL_RISE_MS,
  DEAL_TURN_MS,
  FLIP_MS,
  HOLE_CARD_SNAP_MS,
  REVEAL_PULL_MS,
  SLIDE_MS,
} from "@/scene/blackjack/timeline/timing";
import { easeOutCubic, trackDuration } from "@/scene/common/timeline/tracks";

export const HOLE_CARD = dealerCardKey(HOLE_CARD_INDEX);
export const UPCARD = dealerCardKey(0);

/**
 * A dealt card leaves the shoe square to it, since a jittered card would
 * lean back into the cards behind the mouth, and takes on its jitter as it
 * travels to its slot, so it doesn't turn as it drops onto it.
 */
const DEAL_JITTER_IN: JitterIn = {
  atMs: DEAL_DRAW_MS + DEAL_PULL_MS,
  durationMs: DEAL_RISE_MS + DEAL_TURN_MS,
  easing: easeOutCubic,
};

function cardCue(
  sound: SoundCue["sound"],
  atMs: number,
  isLanding = false,
): SoundCue {
  return { sound, atMs, seat: null, isLanding };
}

/** A card dealt face down makes no turn's sound, which says only what its back shows. */
function dealCues(target: PieceTarget): ReadonlyArray<SoundCue> {
  return [
    cardCue("card-draw", 0),
    ...(isFaceDown(target.pose)
      ? []
      : [cardCue("card-turn", DEAL_DRAW_MS + DEAL_PULL_MS + DEAL_RISE_MS)]),
    cardCue("card-land", DEAL_MS - CARD_TAP_MS, true),
  ];
}

/**
 * A card's turn sounds just as the next card leaves the shoe, so before one
 * dealt face down it would sound like that card flipping.
 */
export function withoutTurnSound(move: Move): Move {
  return {
    ...move,
    cues: move.cues?.filter(({ sound }) => sound !== "card-turn"),
  };
}

export function enterMove(key: PieceKey, target: PieceTarget): Move {
  const base = {
    key,
    kind: "enter",
    piece: "card",
    delayMs: 0,
    layer: target.layer,
    layerChange: null,
  } as const;
  if (key === "shoe") {
    // The shoe's next card appears in place when the shoe fills.
    return { ...base, from: target.pose, path: stayPut, jitterIn: null };
  }
  return {
    ...base,
    from: SHOE_POSE,
    path: dealPath(target.pose),
    jitterIn: DEAL_JITTER_IN,
    cues: dealCues(target),
  };
}

export function slideMove(
  key: PieceKey,
  from: PieceTarget,
  to: PieceTarget,
): Move {
  const piece = pieceOf(key);
  const path = slidePath(to.pose, piece === "chip" ? CHIP_MS : SLIDE_MS);
  return {
    key,
    kind: "move",
    piece,
    delayMs: 0,
    path,
    layer: to.layer,
    layerChange:
      from.layer === to.layer
        ? null
        : {
            layer: to.layer,
            atMs: trackDuration({ segments: path(from.pose) }),
          },
  };
}

/** The face shows from the middle of the half turn, while the card is edge-on. */
export function flipMove(key: PieceKey, to: PieceTarget): Move {
  return {
    key,
    kind: "move",
    piece: "card",
    delayMs: 0,
    path: revealPath(to.pose),
    layer: to.layer,
    layerChange: {
      layer: to.layer,
      atMs: REVEAL_PULL_MS + FLIP_MS / 2,
    },
    cues: [
      cardCue("hole-card-flip", REVEAL_PULL_MS + FLIP_MS - HOLE_CARD_SNAP_MS),
    ],
  };
}

export function peekMove(key: PieceKey, { layer }: PieceTarget): Move {
  return {
    key,
    kind: "move",
    piece: "card",
    delayMs: 0,
    path: peekPath,
    layer,
    layerChange: null,
  };
}

function cardLeaveMove(
  key: PieceKey,
  target: PieceTarget,
  order: number,
  discards: number,
  cues: ReadonlyArray<SoundCue>,
): Move {
  const isShoe = key === "shoe";
  return {
    key,
    kind: "leave",
    piece: "card",
    delayMs: isShoe ? 0 : order * COLLECT_STAGGER_MS,
    path: isShoe
      ? stayPut
      : collectPath(discardPose(Math.max(discards + order, 0) + 1)),
    layer: target.layer,
    layerChange: null,
    cues,
  };
}

/**
 * The cards `next` no longer has, going to the discard holder one after another,
 * the last dealt first, so none rises through a card lying on it. Each lands
 * on the `discards` there and the cards before it. They make one sound
 * between them, as the first sets off.
 */
export function cardLeaveMoves(
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
  discards: number,
): ReadonlyArray<Move> {
  const leaving = [...current]
    .toReversed()
    .filter(([key]) => !next.has(key) && !isChipKey(key));
  const firstCard = leaving.find(([key]) => key !== "shoe")?.[0];
  return leaving.map(([key, target], order) =>
    cardLeaveMove(
      key,
      target,
      order,
      discards,
      key === firstCard ? [cardCue("card-discard", 0)] : [],
    ),
  );
}
