import type { PublicView } from "@game/blackjack/project";
import type { SeatNumber } from "@game/blackjack/rules";
import type { ClientCard } from "@game/blackjack/view";
import { HIDDEN_CARD } from "@game/blackjack/view";

import { TABLE_HEIGHT } from "@/lib/constants";
import { BETTING_BOXES, boxPlacement } from "@/lib/table";
import type { Placement } from "@/lib/table";
import { FACE_DOWN_ROLL, FACE_UP_ROLL } from "@/scene/blackjack/pose";
import type { Pose } from "@/scene/blackjack/pose";
import {
  BACK_LAYER,
  CARD_THICKNESS,
  cardLayerIndex,
} from "@/scene/common/meshes/cards";

export type CardKey = `dealer:${number}` | `hand:${number}:${number}` | "shoe";

export type CardTarget = {
  readonly pose: Pose;
  readonly layer: number;
};

/** Each card in a hand sits this far right of the one before, clear of its corner index. */
export const CARD_FAN_X = 0.16;
/** Between the first cards of two hands at one seat. */
export const HAND_SPACING = 1.5;
/** The dealer's cards overlap by about half, so each reads in full. */
export const DEALER_FAN_X = 0.45;
/** The dealer's first two cards centre on this point, in front of the chip tray. */
const DEALER_ROW = { x: 0, z: -2.95 } as const;
// Clear of the felt, then one card's thickness plus a gap per card above it.
const FELT_CLEARANCE = 0.004;
const CARD_STACK_STEP = CARD_THICKNESS + 0.001;
const CARD_REST_Y = TABLE_HEIGHT + FELT_CLEARANCE;

const SHOE_YAW = (10 * Math.PI) / 180;
/** The shoe's next card, face down at the dealer's left. */
export const SHOE_POSE: Pose = {
  x: 5.5,
  y: CARD_REST_Y,
  z: -4.5,
  yaw: SHOE_YAW,
  roll: FACE_DOWN_ROLL,
};
/** The discard holder, mirrored at the dealer's right. */
export const DISCARD_POSE: Pose = {
  x: -5.5,
  y: CARD_REST_Y,
  z: -4.5,
  yaw: -SHOE_YAW,
  roll: FACE_DOWN_ROLL,
};

export function dealerCardKey(index: number): CardKey {
  return `dealer:${index}`;
}

export function handCardKey(hand: number, index: number): CardKey {
  return `hand:${hand}:${index}`;
}

function cardTarget(card: ClientCard, pose: Pose): CardTarget {
  return { pose, layer: cardLayerIndex(card) };
}

function restingPose(
  frame: Placement,
  localX: number,
  index: number,
  card: ClientCard,
): Pose {
  const cos = Math.cos(frame.rotationY);
  const sin = Math.sin(frame.rotationY);
  return {
    // The frame's +x, turned by its yaw about +y.
    x: frame.x + localX * cos,
    y: CARD_REST_Y + index * CARD_STACK_STEP,
    z: frame.z - localX * sin,
    yaw: frame.rotationY,
    roll: card === HIDDEN_CARD ? FACE_DOWN_ROLL : FACE_UP_ROLL,
  };
}

type SeatHand = {
  readonly seat: SeatNumber;
  readonly id: number;
  readonly cards: ReadonlyArray<ClientCard>;
};

function seatHands(view: PublicView): ReadonlyArray<SeatHand> {
  if (view.round !== null) {
    return view.round.hands;
  }
  return (view.lastRound?.hands ?? []).map(({ seat, hand, cards }) => ({
    seat,
    id: hand,
    cards,
  }));
}

function dealerCards(view: PublicView): ReadonlyArray<ClientCard> {
  return view.round?.dealer ?? view.lastRound?.dealer ?? [];
}

/** A hand's two first cards centre on its spot, and later cards fan to the right. */
function firstCardX(spotX: number, fanX: number): number {
  return spotX - fanX / 2;
}

function addSeatCards(
  targets: Map<CardKey, CardTarget>,
  seat: SeatNumber,
  hands: ReadonlyArray<SeatHand>,
): void {
  const box = BETTING_BOXES[seat - 1];
  if (box === undefined) {
    throw new Error(`No betting box for seat ${seat}`);
  }
  const frame = boxPlacement(box);
  hands.forEach((hand, handIndex) => {
    const spotX = (handIndex - (hands.length - 1) / 2) * HAND_SPACING;
    const startX = firstCardX(spotX, CARD_FAN_X);
    hand.cards.forEach((card, index) => {
      const pose = restingPose(frame, startX + index * CARD_FAN_X, index, card);
      targets.set(handCardKey(hand.id, index), cardTarget(card, pose));
    });
  });
}

/**
 * Where every card on the table rests for this view: this round's, or the
 * last round's until the next bets lock, and the shoe's next card. Motion is
 * the difference between two of these.
 */
export function cardLayout(view: PublicView): ReadonlyMap<CardKey, CardTarget> {
  const targets = new Map<CardKey, CardTarget>();

  const dealerFrame: Placement = { ...DEALER_ROW, rotationY: 0 };
  const dealerStartX = firstCardX(0, DEALER_FAN_X);
  dealerCards(view).forEach((card, index) => {
    const pose = restingPose(
      dealerFrame,
      dealerStartX + index * DEALER_FAN_X,
      index,
      card,
    );
    targets.set(dealerCardKey(index), cardTarget(card, pose));
  });

  const bySeat = Map.groupBy(seatHands(view), (hand) => hand.seat);
  for (const [seat, hands] of bySeat) {
    addSeatCards(targets, seat, hands);
  }

  if (view.shoe.remaining > 0) {
    targets.set("shoe", { pose: SHOE_POSE, layer: BACK_LAYER });
  }
  return targets;
}
