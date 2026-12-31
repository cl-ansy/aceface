import type {
  PublicView,
  SeatNumber,
  ClientCard,
} from "@aceface/engine/blackjack";
import {
  isSeatNumber,
  SEAT_NUMBERS,
  HIDDEN_CARD,
  HOLE_CARD_INDEX,
} from "@aceface/engine/blackjack";

import type { ChipDenomination } from "@/lib/chips";
import { boxPlacement, TABLE } from "@/lib/table";
import type { Placement } from "@/lib/table";
import {
  CARD_REST_Y,
  FACE_DOWN_REST_Y,
  FLAT_REST,
  cardRests,
  tuckedRests,
} from "@/scene/blackjack/pieces/cardRests";
import type { CardRest } from "@/scene/blackjack/pieces/cardRests";
import {
  chipStack,
  MAX_CHIPS_PER_STACK,
  WAGER_STACKS,
} from "@/scene/blackjack/pieces/chipStack";
import {
  MAX_PURSE_COLUMN,
  PURSE_SLOTS,
  startingPurse,
} from "@/scene/blackjack/pieces/purse";
import type { Purse } from "@/scene/blackjack/pieces/purse";
import {
  FACE_DOWN_ROLL,
  FACE_UP_ROLL,
  LEVEL_PITCH,
} from "@/scene/common/meshes/pose";
import type { Pose } from "@/scene/common/meshes/pose";
import type { PieceTarget } from "@/scene/common/timeline/moves";
import {
  BACK_LAYER,
  CARD_LENGTH,
  CARD_THICKNESS,
  CARD_WIDTH,
  cardLayerIndex,
} from "@/scene/common/meshes/cards";
import {
  CHIP_DIAMETER,
  CHIP_THICKNESS,
  chipLayerIndex,
} from "@/scene/common/meshes/chipModel";

/** "shoe" is the shoe's front card, and "discard" the discards' top one, which no layout has: the pile grows as cards land on it. */
export type CardKey =
  `dealer:${number}` | `hand:${number}:${number}` | "shoe" | "discard";
/**
 * A chip in a seat's stack for its nth hand (the bet while betting is n = 0,
 * the same as its first hand's after bets lock), or in its insurance stack.
 */
export type ChipKey =
  | `stack:${number}:${number}:${number}`
  | `insurance:${number}:${number}`
  | `purse:${number}:${number}:${number}`;
type PurseKey = Extract<ChipKey, `purse:${string}`>;
export type PieceKey = CardKey | ChipKey;
export type Piece = "card" | "chip";

/** The share of a card's width each card in a hand shows of the one under it, its corner index. */
const CARD_FAN_SHARE = 0.2;
/** The share of a card's width each dealer card shows of the one under it, enough to read in full. */
const DEALER_FAN_SHARE = 0.57;
/** The most cards a hand fans out before hands at one seat would touch. */
const FANNED_CARDS = 5;
/** Between two hands at one seat, each fanned out in full. */
const HAND_GAP = 0.08;
export const CARD_FAN_X = CARD_WIDTH * CARD_FAN_SHARE;
const HAND_SPACING = CARD_WIDTH + (FANNED_CARDS - 1) * CARD_FAN_X + HAND_GAP;
export const DEALER_FAN_X = CARD_WIDTH * DEALER_FAN_SHARE;
const FELT_CLEARANCE = 0.004;
/** Between two stacks side by side. */
export const CHIP_GAP = 0.05;

/** The base of a chip lying on the felt. */
export const CHIP_REST_Y = TABLE.feltY + FELT_CLEARANCE;
/** A hand's bet sits nearer the player than its cards, a gap clear of them. */
export const BET_LOCAL_Z = CARD_LENGTH / 2 + CHIP_DIAMETER / 2 + CHIP_GAP;
/** A doubled hand's second stack, beside its first on the right. */
const DOUBLE_LOCAL_X = CHIP_DIAMETER + CHIP_GAP;
/** A payout lands beside the bet on the left, and a bet's second stack stands there. */
const PAYOUT_LOCAL_X = -(CHIP_DIAMETER + CHIP_GAP);
/** Between two of a purse's columns. */
const PURSE_COLUMN_GAP = 0.02;

const SHOE_MOUTH = TABLE.shoeMouth;
/** The seat whose betting box the shoe points at, in the middle of the play area. */
const SHOE_AIM_SEAT: SeatNumber = 4;
const SHOE_AIM = shoeAim();
/** The mouth, the shoe's -x, turned by this yaw to face SHOE_AIM. */
const SHOE_YAW = Math.atan2(
  SHOE_AIM.z - SHOE_MOUTH.z,
  SHOE_MOUTH.x - SHOE_AIM.x,
);
/**
 * How far the shoe's cards lean back from upright, away from its mouth, so
 * the front card shows its back to the room. Nothing holds them up.
 */
export const SHOE_LEAN = (30 * Math.PI) / 180;
/** How steeply the shoe's floor, where the cards' lower edges sit, rises from its mouth to its back. */
export const SHOE_FLOOR_RISE = (15 * Math.PI) / 180;
/**
 * A card stands on its long edge with its face toward the back of the shoe,
 * turned from face down by a quarter turn less the lean. With SHOE_YAW its
 * back faces the play area.
 */
const SHOE_ROLL = FACE_DOWN_ROLL + Math.PI / 2 - SHOE_LEAN;
/** The front card's centre above its lower edge, which rests on the felt. */
const SHOE_FRONT_RISE =
  (CARD_WIDTH / 2) * Math.cos(SHOE_LEAN) +
  (CARD_THICKNESS / 2) * Math.sin(SHOE_LEAN);
/** The shoe's next card, standing at its mouth. */
export const SHOE_POSE: Pose = {
  x: SHOE_MOUTH.x,
  y: TABLE.feltY + FELT_CLEARANCE + SHOE_FRONT_RISE,
  z: SHOE_MOUTH.z,
  yaw: SHOE_YAW,
  roll: SHOE_ROLL,
  pitch: LEVEL_PITCH,
};
/** The top card of a pile of `cards` in the discard holder. */
export function discardPose(cards: number): Pose {
  const { x, z, rotationY } = TABLE.discardSpot;
  return {
    x,
    y:
      FACE_DOWN_REST_Y +
      TABLE.discardHolder.floor +
      (cards - 1) * CARD_THICKNESS,
    z,
    yaw: rotationY,
    roll: FACE_DOWN_ROLL,
    pitch: LEVEL_PITCH,
  };
}

export function dealerCardKey(index: number): CardKey {
  return `dealer:${index}`;
}

export function handCardKey(hand: number, index: number): CardKey {
  return `hand:${hand}:${index}`;
}

export function stackChipKey(
  seat: SeatNumber,
  handPlace: number,
  index: number,
): ChipKey {
  return `stack:${seat}:${handPlace}:${index}`;
}

export function insuranceChipKey(seat: SeatNumber, index: number): ChipKey {
  return `insurance:${seat}:${index}`;
}

export function pieceOf(key: PieceKey): Piece {
  return key.startsWith("stack:") ||
    key.startsWith("insurance:") ||
    key.startsWith("purse:")
    ? "chip"
    : "card";
}

export function isChipKey(key: PieceKey): key is ChipKey {
  return pieceOf(key) === "chip";
}

/**
 * A chip of a seat's purse: the `index`th of its chips of this denomination,
 * counted from the bottom of their first column.
 */
export function purseChipKey(
  seat: SeatNumber,
  denomination: ChipDenomination,
  index: number,
): ChipKey {
  return `purse:${seat}:${denomination}:${index}`;
}

export function isPurseKey(key: PieceKey): key is PurseKey {
  return key.startsWith("purse:");
}

/** The seat a chip belongs to. */
export function chipSeat(key: ChipKey): SeatNumber {
  const seat = Number(key.split(":")[1]);
  if (!isSeatNumber(seat)) {
    throw new Error(`${key} names no seat`);
  }
  return seat;
}

/** A chip's place among those its key counts, from 0 at the bottom. */
export function chipIndex(key: ChipKey): number {
  return Number(key.split(":").at(-1));
}

/** The chip `index` up a stack whose bottom chip is at `base`. */
export function stackPose(base: Pose, index: number): Pose {
  return { ...base, y: CHIP_REST_Y + index * CHIP_THICKNESS };
}

/** The seat's purse, facing its player like the box: +x to the player's right. */
export function purseFrame(seat: SeatNumber): Placement {
  const box = TABLE.bettingBoxes[seat - 1];
  const cupHolder = TABLE.cupHolders[seat - 1];
  if (box === undefined || cupHolder === undefined) {
    throw new Error(`No purse for seat ${seat}`);
  }
  return {
    x: box.x + (cupHolder.x - box.x) * TABLE.purseShare,
    z: box.z + (cupHolder.z - box.z) * TABLE.purseShare,
    rotationY: boxPlacement(box).rotationY,
  };
}

/** Where a seat's chips leave its purse for the felt and come back to join it. */
export function pursePose(seat: SeatNumber, index: number): Pose {
  return stackPose(inFrame(purseFrame(seat), 0, 0), index);
}

/** A point in a box's frame: +x to its player's right, +z toward its player. */
export function inFrame(
  frame: Placement,
  localX: number,
  localZ: number,
): Pose {
  const cos = Math.cos(frame.rotationY);
  const sin = Math.sin(frame.rotationY);
  return {
    x: frame.x + localX * cos + localZ * sin,
    y: CHIP_REST_Y,
    z: frame.z - localX * sin + localZ * cos,
    yaw: frame.rotationY,
    roll: FACE_UP_ROLL,
    pitch: LEVEL_PITCH,
  };
}

/** The same spot moved `localX` along its own frame's x. */
function besidePose(pose: Pose, localX: number): Pose {
  return {
    ...pose,
    x: pose.x + localX * Math.cos(pose.yaw),
    z: pose.z - localX * Math.sin(pose.yaw),
  };
}

function cardTarget(card: ClientCard, pose: Pose): PieceTarget {
  return { pose, layer: cardLayerIndex(card) };
}

function restingPose(
  frame: Placement,
  localX: number,
  rest: CardRest,
  card: ClientCard,
): Pose {
  return {
    ...inFrame(frame, localX, 0),
    y: CARD_REST_Y + rest.rise,
    roll: (card === HIDDEN_CARD ? FACE_DOWN_ROLL : FACE_UP_ROLL) + rest.tilt,
  };
}

type SeatHand = {
  readonly seat: SeatNumber;
  readonly id: number;
  readonly cards: ReadonlyArray<ClientCard>;
};

export function seatHands(view: PublicView): ReadonlyArray<SeatHand> {
  if (view.round !== null) {
    return view.round.hands;
  }
  return (view.lastRound?.hands ?? []).map(({ seat, hand, cards }) => ({
    seat,
    id: hand,
    cards,
  }));
}

export function dealerCards(view: PublicView): ReadonlyArray<ClientCard> {
  return view.round?.dealer ?? view.lastRound?.dealer ?? [];
}

/** A hand's two first cards centre on its spot, and later cards fan to the right. */
export function firstCardX(spotX: number, fanX: number): number {
  return spotX - fanX / 2;
}

function shoeAim(): { readonly x: number; readonly z: number } {
  const box = TABLE.bettingBoxes[SHOE_AIM_SEAT - 1];
  if (box === undefined) {
    throw new Error(
      `No betting box for seat ${SHOE_AIM_SEAT} to aim the shoe at`,
    );
  }
  return box;
}

export function seatFrame(seat: SeatNumber): Placement {
  const box = TABLE.bettingBoxes[seat - 1];
  if (box === undefined) {
    throw new Error(`No betting box for seat ${seat}`);
  }
  return boxPlacement(box);
}

/** Where a seat's nth hand centres, across its box. */
export function handSpotX(handPlace: number, handCount: number): number {
  return (handPlace - (handCount - 1) / 2) * HAND_SPACING;
}

function addSeatCards(
  targets: Map<CardKey, PieceTarget>,
  seat: SeatNumber,
  hands: ReadonlyArray<SeatHand>,
): void {
  const frame = seatFrame(seat);
  hands.forEach((hand, handIndex) => {
    const spotX = handSpotX(handIndex, hands.length);
    const startX = firstCardX(spotX, CARD_FAN_X);
    const rests = cardRests(hand.cards, CARD_FAN_X);
    hand.cards.forEach((card, index) => {
      const pose = restingPose(
        frame,
        startX + index * CARD_FAN_X,
        rests[index] ?? FLAT_REST,
        card,
      );
      targets.set(handCardKey(hand.id, index), cardTarget(card, pose));
    });
  });
}

/**
 * Where every card on the table rests for this view: this round's, or the
 * last round's while the view shown has it, and the shoe's next card. Motion is
 * the difference between two of these.
 */
export function cardLayout(
  view: PublicView,
): ReadonlyMap<CardKey, PieceTarget> {
  const targets = new Map<CardKey, PieceTarget>();

  const dealerFrame: Placement = { ...TABLE.dealerRow, rotationY: 0 };
  const dealerStartX = firstCardX(0, DEALER_FAN_X);
  const dealer = dealerCards(view);
  const [upcard] = dealer;
  const dealerRests =
    upcard !== undefined && dealer[HOLE_CARD_INDEX] === HIDDEN_CARD
      ? tuckedRests(upcard, DEALER_FAN_X)
      : cardRests(dealer, DEALER_FAN_X);
  dealer.forEach((card, index) => {
    const pose = restingPose(
      dealerFrame,
      dealerStartX + index * DEALER_FAN_X,
      dealerRests[index] ?? FLAT_REST,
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

/** The base of a wager's nth stack, each `besideX` along from the last. */
function wagerStackPose(base: Pose, stack: number, besideX: number): Pose {
  return besidePose(base, stack * besideX);
}

/**
 * Where a payout stands beside a bet: the first place for a stack past the
 * bet's own with no `standing` chip on it, or the place after the last.
 */
export function payoutPose(betBase: Pose, standing: ReadonlyArray<Pose>): Pose {
  for (let stack = 1; stack < WAGER_STACKS; stack++) {
    const place = wagerStackPose(betBase, stack, PAYOUT_LOCAL_X);
    if (!standing.some(({ x, z }) => x === place.x && z === place.z)) {
      return place;
    }
  }
  return wagerStackPose(betBase, WAGER_STACKS, PAYOUT_LOCAL_X);
}

/**
 * A wager's chips, in up to WAGER_STACKS stacks of MAX_CHIPS_PER_STACK
 * from `base`, each further one `besideX` along from the last.
 */
function addStack(
  targets: Map<ChipKey, PieceTarget>,
  base: Pose,
  amountCents: number,
  key: (index: number) => ChipKey,
  besideX: number,
  firstIndex = 0,
): number {
  const chips = chipStack(amountCents, WAGER_STACKS * MAX_CHIPS_PER_STACK);
  chips.forEach((denomination, index) => {
    const stack = Math.floor(index / MAX_CHIPS_PER_STACK);
    targets.set(key(firstIndex + index), {
      pose: stackPose(
        wagerStackPose(base, stack, besideX),
        index % MAX_CHIPS_PER_STACK,
      ),
      layer: chipLayerIndex(denomination),
    });
  });
  return firstIndex + chips.length;
}

/**
 * A seat's purse as columns of chips in a row across it, each value's
 * columns in its place, each column up to MAX_PURSE_COLUMN.
 */
function addPurse(
  targets: Map<ChipKey, PieceTarget>,
  seat: SeatNumber,
  purse: Purse,
): void {
  const pitch = CHIP_DIAMETER + PURSE_COLUMN_GAP;
  const frame = purseFrame(seat);
  const middle = (PURSE_SLOTS - 1) / 2;
  for (const { denomination, chips } of purse.runs) {
    const place = purse.places.get(denomination);
    if (place === undefined) {
      throw new Error(
        `Seat ${seat}'s purse has no place for its ${denomination}s`,
      );
    }
    for (let index = 0; index < chips; index++) {
      const slot = place - Math.floor(index / MAX_PURSE_COLUMN);
      const base = inFrame(frame, (slot - middle) * pitch, 0);
      targets.set(purseChipKey(seat, denomination, index), {
        pose: stackPose(base, index % MAX_PURSE_COLUMN),
        layer: chipLayerIndex(denomination),
      });
    }
  }
}

/**
 * Where every chip on the felt rests for this view: each seat's purse, its
 * bet while betting, then a stack per unsettled hand (two if it doubled) and
 * each taken insurance until it settles. A seat missing from `purses` shows
 * its balance's starting purse.
 */
export function chipLayout(
  view: PublicView,
  purses: ReadonlyMap<SeatNumber, Purse> = new Map(),
): ReadonlyMap<ChipKey, PieceTarget> {
  const targets = new Map<ChipKey, PieceTarget>();
  for (const seat of SEAT_NUMBERS) {
    const balanceCents = view.seats[seat]?.balanceCents;
    if (balanceCents !== undefined) {
      addPurse(targets, seat, purses.get(seat) ?? startingPurse(balanceCents));
    }
  }
  return new Map([...targets, ...boxChipLayout(view)]);
}

/** Where every chip in the boxes rests for this view, whatever the purses hold. */
export function boxChipLayout(
  view: PublicView,
): ReadonlyMap<ChipKey, PieceTarget> {
  const targets = new Map<ChipKey, PieceTarget>();
  if (view.round === null) {
    for (const seat of SEAT_NUMBERS) {
      const betCents = view.seats[seat]?.betCents;
      if (betCents) {
        addStack(
          targets,
          inFrame(seatFrame(seat), 0, BET_LOCAL_Z),
          betCents,
          (index) => stackChipKey(seat, 0, index),
          PAYOUT_LOCAL_X,
        );
      }
    }
    return targets;
  }

  const bySeat = Map.groupBy(view.round.hands, (hand) => hand.seat);
  for (const [seat, hands] of bySeat) {
    const frame = seatFrame(seat);
    hands.forEach((hand, handPlace) => {
      if (hand.settlement !== null) {
        return;
      }
      const key = (index: number) => stackChipKey(seat, handPlace, index);
      const spotX = handSpotX(handPlace, hands.length);
      const stakeCents = hand.doubled ? hand.betCents / 2 : hand.betCents;
      const next = addStack(
        targets,
        inFrame(frame, spotX, BET_LOCAL_Z),
        stakeCents,
        key,
        PAYOUT_LOCAL_X,
      );
      if (hand.doubled) {
        addStack(
          targets,
          inFrame(frame, spotX + DOUBLE_LOCAL_X, BET_LOCAL_Z),
          stakeCents,
          key,
          DOUBLE_LOCAL_X,
          next,
        );
      }
    });
  }
  for (const offer of view.round.insurance) {
    if (
      offer.kind === "insurance" &&
      offer.answer === "taken" &&
      !offer.settled
    ) {
      addStack(
        targets,
        inFrame(seatFrame(offer.seat), 0, TABLE.insuranceLocalZ),
        offer.amountCents,
        (index) => insuranceChipKey(offer.seat, index),
        PAYOUT_LOCAL_X,
      );
    }
  }
  return targets;
}

/** Every card and chip on the table for this view, with these purses. */
export function tableLayout(
  view: PublicView,
  purses: ReadonlyMap<SeatNumber, Purse> = new Map(),
): ReadonlyMap<PieceKey, PieceTarget> {
  return new Map<PieceKey, PieceTarget>([
    ...cardLayout(view),
    ...chipLayout(view, purses),
  ]);
}
