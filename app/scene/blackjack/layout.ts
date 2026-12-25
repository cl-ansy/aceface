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
  CHIP_DIAMETER,
  CHIP_GAP,
  CHIP_THICKNESS,
  chipLayerIndex,
  chipStack,
  MAX_CHIPS_PER_STACK,
  WAGER_STACKS,
  MAX_PURSE_COLUMN,
  PURSE_SLOTS,
} from "@/scene/blackjack/chips";
import { startingPurse } from "@/scene/blackjack/purse";
import type { Purse } from "@/scene/blackjack/purse";
import {
  FACE_DOWN_ROLL,
  FACE_UP_ROLL,
  JITTER_OFFSET,
  JITTER_YAW,
  LEVEL_PITCH,
} from "@/scene/blackjack/pose";
import type { Pose } from "@/scene/blackjack/pose";
import {
  BACK_LAYER,
  CARD_BOW,
  CARD_LENGTH,
  CARD_THICKNESS,
  CARD_WIDTH,
  cardLayerIndex,
} from "@/scene/common/meshes/cards";
import { DEFAULT_AZIMUTH, railAzimuth } from "@/scene/common/cameras/orbit";

export type CardKey = `dealer:${number}` | `hand:${number}:${number}` | "shoe";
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

export type PieceTarget = {
  readonly pose: Pose;
  readonly layer: number;
};

/** A hand's badge or its amount tag, by the hand's id, an empty seat's Sit button, a taken seat's name, or the dealer's badge. */
export type AnchorKey =
  | `hand:${number}`
  | `amount:${number}`
  | `sit:${number}`
  | `name:${number}`
  | "dealer";

export type Anchor = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
};

/** The share of a card's width each card in a hand shows of the one under it, its corner index. */
const CARD_FAN_SHARE = 0.2;
/** The share of a card's width each dealer card shows of the one under it, enough to read in full. */
const DEALER_FAN_SHARE = 0.57;
/** The most cards a hand fans out before hands at one seat would touch. */
const FANNED_CARDS = 5;
/** Between two hands at one seat, each fanned out in full. */
const HAND_GAP = 0.08;
export const CARD_FAN_X = CARD_WIDTH * CARD_FAN_SHARE;
export const HAND_SPACING =
  CARD_WIDTH + (FANNED_CARDS - 1) * CARD_FAN_X + HAND_GAP;
export const DEALER_FAN_X = CARD_WIDTH * DEALER_FAN_SHARE;
const FELT_CLEARANCE = 0.004;
const CARD_GAP = 0.001;
/** Half the bowed card's height: its long edges below its centre face up, its middle face down. */
const CARD_HALF_HEIGHT = (CARD_THICKNESS + CARD_BOW) / 2;
/** A face-up card's centre, its bowed shape a gap clear of the felt. */
export const CARD_REST_Y = TABLE.feltY + CARD_HALF_HEIGHT + CARD_GAP;
/**
 * The share of the model's bow a face-down card keeps: it lies nearly flat
 * until a dealer's flip bends it face up.
 */
export const FACE_DOWN_BOW = 0.25;
/** A face-down card's centre, its flatter shape a gap clear of the felt. */
export const FACE_DOWN_REST_Y =
  TABLE.feltY + (CARD_THICKNESS + FACE_DOWN_BOW * CARD_BOW) / 2 + CARD_GAP;

/** The base of a chip lying on the felt. */
export const CHIP_REST_Y = TABLE.feltY + FELT_CLEARANCE;
/** A hand's bet sits nearer the player than its cards, a gap clear of them. */
const BET_LOCAL_Z = CARD_LENGTH / 2 + CHIP_DIAMETER / 2 + CHIP_GAP;
/** A doubled hand's second stack, beside its first on the right. */
const DOUBLE_LOCAL_X = CHIP_DIAMETER + CHIP_GAP;
/** A payout lands beside the bet on the left, and a bet's second stack stands there. */
const PAYOUT_LOCAL_X = -(CHIP_DIAMETER + CHIP_GAP);
/** Between two of a purse's columns. */
const PURSE_COLUMN_GAP = 0.02;
/**
 * Standing on edge across a trough, tipped up from lying flat, so its face
 * is toward the players with the mark upright.
 */
const ON_EDGE_PITCH = Math.PI / 2;
// A badge clears its cards' far end, toward the dealer, the dealer's too: on
// the new table the dealer's cards sit far enough toward the players that a
// badge past their near end leaves a phone's screen from the outer seats.
const BADGE_CLEARANCE = 0.4;
const BADGE_LOCAL_Z = -(CARD_LENGTH / 2 + BADGE_CLEARANCE);
const DEALER_BADGE_Z = TABLE.dealerRow.z + BADGE_LOCAL_Z;
const BADGE_Y = TABLE.feltY + 0.05;
/** Where the dealer's badge floats, past the far end of the dealer's cards. */
export const DEALER_BADGE_ANCHOR: Anchor = {
  x: TABLE.dealerRow.x,
  y: BADGE_Y,
  z: DEALER_BADGE_Z,
};
// An amount tag sits past the hand's bet on the player's side, so a hand
// reads from the dealer down: its badge, its cards, its chips, its amount.
const AMOUNT_CLEARANCE = 0.12;
const AMOUNT_LOCAL_Z = BET_LOCAL_Z + CHIP_DIAMETER / 2 + AMOUNT_CLEARANCE;

/** A name lies on the player's edge of the seat's purse. */
const NAME_LOCAL_Z = CHIP_DIAMETER / 2;

const SHOE_MOUTH = TABLE.shoeMouth;
/** The seat whose betting box the shoe points at, in the middle of the play area. */
const SHOE_AIM_SEAT: SeatNumber = 4;
const SHOE_AIM = shoeAim();
/** The mouth, the shoe's -x, turned by this yaw to face SHOE_AIM. */
const SHOE_YAW = Math.atan2(
  SHOE_AIM.z - SHOE_MOUTH.z,
  SHOE_MOUTH.x - SHOE_AIM.x,
);
const DISCARD_YAW = (-10 * Math.PI) / 180;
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
/** The discard holder, at the dealer's right. */
export const DISCARD_POSE: Pose = {
  x: TABLE.discardSpot.x,
  y: CARD_REST_Y,
  z: TABLE.discardSpot.z,
  yaw: DISCARD_YAW,
  roll: FACE_DOWN_ROLL,
  pitch: LEVEL_PITCH,
};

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
function purseFrame(seat: SeatNumber): Placement {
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

/** The rack's troughs' shared floor line, from the dealer's end toward the players. */
function troughFloor() {
  const { dealerEndZ, playerEndZ, dealerEndFloorY, playerEndFloorY } =
    TABLE.chipRack;
  const length = Math.hypot(
    playerEndZ - dealerEndZ,
    playerEndFloorY - dealerEndFloorY,
  );
  return {
    length,
    alongZ: (playerEndZ - dealerEndZ) / length,
    alongY: (playerEndFloorY - dealerEndFloorY) / length,
  };
}

/**
 * The chip `slot` places from the dealer's end of a trough. On edge, a chip
 * rests on the trough's floor, and its base is the face toward the dealer.
 * Where the floor slopes, the chip tips with it, so a run stands face to
 * face along the floor.
 */
function troughPose(trough: number, slot: number): Pose {
  const x = TABLE.chipRack.troughXs[trough];
  if (x === undefined) {
    throw new Error(`The rack has no trough ${trough}`);
  }
  const { alongZ, alongY } = troughFloor();
  const along = slot * CHIP_THICKNESS;
  const radius = CHIP_DIAMETER / 2;
  return {
    x,
    y: TABLE.chipRack.dealerEndFloorY + along * alongY + radius * alongZ,
    z: TABLE.chipRack.dealerEndZ + along * alongZ - radius * alongY,
    yaw: 0,
    roll: FACE_UP_ROLL,
    pitch: ON_EDGE_PITCH - Math.asin(alongY),
  };
}

/** A chip of the rack's float. */
export type FloatChip = {
  readonly pose: Pose;
  readonly denomination: ChipDenomination;
  /** First or last in its trough, the only chips whose faces show. */
  readonly runEnd: boolean;
};

/** Every chip of the rack's float, where it stands. */
export function rackFloat(): ReadonlyArray<FloatChip> {
  return TABLE.rackFloat.flatMap(({ denomination, chips }, trough) =>
    Array.from({ length: chips }, (_, slot) => ({
      pose: troughPose(trough, slot),
      denomination,
      runEnd: slot === 0 || slot === chips - 1,
    })),
  );
}

/**
 * Where a chip of this denomination goes into the rack, or comes out of it:
 * the `index`th place past the float in the first trough holding it.
 */
export function trayPose(denomination: ChipDenomination, index: number): Pose {
  const trough = TABLE.rackFloat.findIndex(
    (run) => run.denomination === denomination,
  );
  const run = TABLE.rackFloat[trough];
  if (run === undefined) {
    throw new Error(`The rack holds no ${denomination} chips`);
  }
  return troughPose(trough, run.chips + index);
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

/** The bow's steepest slope, at a card's long edges. */
const BOW_SLOPE = (4 * CARD_BOW) / CARD_WIDTH;
/** The most two cards' jitters can move one across the other, at the cards' ends: their offsets, and their turns. */
const JITTER_SHIFT = 2 * JITTER_OFFSET + CARD_LENGTH * JITTER_YAW;
/** Points across a card where its surfaces are held clear of the felt and the card under it. */
const SECTION_SAMPLES = 16;
/** The furthest a fanned card turns, its free edge down, looking for its rest. */
export const MAX_CARD_TILT = 0.5;
const TILT_SEARCH_STEPS = 40;
/** A face-up card's centre over the felt when it lies flat on it. */
const FLAT_HEIGHT = CARD_HALF_HEIGHT + CARD_GAP;

/**
 * A bowed card's surface over its centre at `x` across it: arched face up,
 * cupped a little face down.
 */
export function bowOffset(card: ClientCard, x: number): number {
  const across = (2 * x) / CARD_WIDTH;
  const arch = CARD_BOW * (1 - across * across) - CARD_BOW / 2;
  return card === HIDDEN_CARD ? -arch * FACE_DOWN_BOW : arch;
}

/**
 * A card at rest in a fanned hand: how far its centre stands over the first
 * card's, and how far it turns about its long axis, its free edge down.
 */
export type CardRest = { readonly rise: number; readonly tilt: number };

type SectionPoint = { readonly x: number; readonly y: number };

/** A card lying in a hand's cross-section across the cards' width, with heights over the felt. */
type LyingCard = {
  readonly card: ClientCard;
  readonly centre: SectionPoint;
  readonly tilt: number;
};

/** A card's top or underside across its width, turned by its tilt about its centre. */
function cardSection(
  { card, centre, tilt }: LyingCard,
  side: "top" | "underside",
): ReadonlyArray<SectionPoint> {
  const surface = side === "top" ? CARD_THICKNESS / 2 : -CARD_THICKNESS / 2;
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  return Array.from({ length: SECTION_SAMPLES + 1 }, (_, sample) => {
    const x = -CARD_WIDTH / 2 + (CARD_WIDTH * sample) / SECTION_SAMPLES;
    const y = bowOffset(card, x) + surface;
    return { x: centre.x + x * cos - y * sin, y: centre.y + x * sin + y * cos };
  });
}

/** Where a section stands at `x`, between its points, or null past its ends. */
function sectionHeightAt(
  section: ReadonlyArray<SectionPoint>,
  x: number,
): number | null {
  for (let index = 1; index < section.length; index++) {
    const from = section[index - 1];
    const to = section[index];
    if (from && to && x >= from.x && x <= to.x) {
      return from.y + ((x - from.x) / (to.x - from.x)) * (to.y - from.y);
    }
  }
  return null;
}

/** How high a card's centre has to stand, turned `tilt`, to clear the felt and, apart, the card under it. */
function clearingHeights(
  below: LyingCard,
  card: ClientCard,
  x: number,
  tilt: number,
): { readonly felt: number; readonly below: number } {
  const underside = cardSection(
    { card, centre: { x, y: 0 }, tilt },
    "underside",
  );
  const top = cardSection(below, "top");
  // Jitter slides one card across the other, so the gap allows for the
  // slope of the surface it slides over.
  const jitterClearance =
    (BOW_SLOPE + Math.abs(Math.tan(below.tilt))) * JITTER_SHIFT;
  const overBelow = underside.flatMap((point) => {
    const height = sectionHeightAt(top, point.x);
    return height === null
      ? []
      : [height + CARD_GAP + jitterClearance - point.y];
  });
  return {
    felt: CARD_GAP - Math.min(...underside.map((point) => point.y)),
    below: Math.max(-Infinity, ...overBelow),
  };
}

/**
 * Lays a card `x` across from the one under it as a card falls: turning its
 * free edge down until it rests on both the felt and the card under it,
 * where its centre stands lowest.
 */
function restOn(below: LyingCard, card: ClientCard, x: number): LyingCard {
  const level = clearingHeights(below, card, x, 0);
  if (level.felt >= level.below) {
    return { card, centre: { x, y: level.felt }, tilt: 0 };
  }
  // Turning further lowers what the card under it needs and raises what the
  // felt does, so the rest is where they meet.
  let resting = -MAX_CARD_TILT;
  let hanging = 0;
  for (let step = 0; step < TILT_SEARCH_STEPS; step++) {
    const tilt = (resting + hanging) / 2;
    const heights = clearingHeights(below, card, x, tilt);
    if (heights.felt >= heights.below) {
      resting = tilt;
    } else {
      hanging = tilt;
    }
  }
  const heights = clearingHeights(below, card, x, resting);
  return {
    card,
    centre: { x, y: Math.max(heights.felt, heights.below) },
    tilt: resting,
  };
}

const FLAT_REST: CardRest = { rise: 0, tilt: 0 };
const restsByHand = new Map<string, ReadonlyArray<CardRest>>();

/** Where each card of a hand fanned `fanX` apart rests: the first flat on the felt, each after on the one before and the felt. */
export function cardRests(
  cards: ReadonlyArray<ClientCard>,
  fanX: number,
): ReadonlyArray<CardRest> {
  const key = `${fanX}:${cards.map((card) => (card === HIDDEN_CARD ? "down" : "up")).join(",")}`;
  const known = restsByHand.get(key);
  if (known !== undefined) {
    return known;
  }
  const lying: Array<LyingCard> = [];
  cards.forEach((card, index) => {
    const below = lying[index - 1];
    lying.push(
      below === undefined
        ? {
            card,
            centre: {
              x: 0,
              y:
                card === HIDDEN_CARD
                  ? FACE_DOWN_REST_Y - TABLE.feltY
                  : FLAT_HEIGHT,
            },
            tilt: 0,
          }
        : restOn(below, card, below.centre.x + fanX),
    );
  });
  const rests = lying.map(({ centre, tilt }) => ({
    rise: centre.y - FLAT_HEIGHT,
    tilt,
  }));
  restsByHand.set(key, rests);
  return rests;
}

/**
 * The dealer's cards while the hole card is face down: it lies flat under the
 * upcard, which leans on it from the left, so its rest is a card's leaning
 * from the right, mirrored.
 */
function tuckedRests(upcard: ClientCard): ReadonlyArray<CardRest> {
  const [hole = FLAT_REST, leaning = FLAT_REST] = cardRests(
    [HIDDEN_CARD, upcard],
    DEALER_FAN_X,
  );
  return [{ rise: leaning.rise, tilt: -leaning.tilt }, hole];
}

function restingPose(
  frame: Placement,
  localX: number,
  rest: CardRest,
  card: ClientCard,
): Pose {
  const cos = Math.cos(frame.rotationY);
  const sin = Math.sin(frame.rotationY);
  return {
    // The frame's +x, turned by its yaw about +y.
    x: frame.x + localX * cos,
    y: CARD_REST_Y + rest.rise,
    z: frame.z - localX * sin,
    yaw: frame.rotationY,
    roll: (card === HIDDEN_CARD ? FACE_DOWN_ROLL : FACE_UP_ROLL) + rest.tilt,
    pitch: LEVEL_PITCH,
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

function shoeAim(): { readonly x: number; readonly z: number } {
  const box = TABLE.bettingBoxes[SHOE_AIM_SEAT - 1];
  if (box === undefined) {
    throw new Error(
      `No betting box for seat ${SHOE_AIM_SEAT} to aim the shoe at`,
    );
  }
  return box;
}

function seatFrame(seat: SeatNumber): Placement {
  const box = TABLE.bettingBoxes[seat - 1];
  if (box === undefined) {
    throw new Error(`No betting box for seat ${seat}`);
  }
  return boxPlacement(box);
}

/**
 * The azimuth the camera opens on for `seat`: facing its box, or the centre
 * seat's view for a spectator. The box, not the cup holder, since the boxes
 * fan out less than the seats and an outer seat's hand would sit off to the
 * side.
 */
export function seatHomeAzimuth(seat: SeatNumber | null): number {
  return seat === null ? DEFAULT_AZIMUTH : railAzimuth(seatFrame(seat));
}

/** Where a seat's nth hand centres, across its box. */
function handSpotX(handPlace: number, handCount: number): number {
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
      ? tuckedRests(upcard)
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

export function handAnchorKey(hand: number): AnchorKey {
  return `hand:${hand}`;
}

export function amountAnchorKey(hand: number): AnchorKey {
  return `amount:${hand}`;
}

export function sitAnchorKey(seat: SeatNumber): AnchorKey {
  return `sit:${seat}`;
}

export function nameAnchorKey(seat: SeatNumber): AnchorKey {
  return `name:${seat}`;
}

/** The middle of a seat's betting box. */
export function boxAnchor(seat: SeatNumber): Anchor {
  const { x, z } = seatFrame(seat);
  return { x, y: BADGE_Y, z };
}

/** The corners of the rectangle each seat's cards lie in, all its hands in one. */
export function cardAreas(
  view: PublicView,
): ReadonlyArray<ReadonlyArray<Anchor>> {
  const bySeat = Map.groupBy(seatHands(view), (hand) => hand.seat);
  return [...bySeat].map(([seat, hands]) => {
    const frame = seatFrame(seat);
    const starts = hands.map((_, handPlace) =>
      firstCardX(handSpotX(handPlace, hands.length), CARD_FAN_X),
    );
    const ends = hands.map(
      ({ cards }, handPlace) =>
        (starts[handPlace] ?? 0) + (cards.length - 1) * CARD_FAN_X,
    );
    const left = Math.min(...starts) - CARD_WIDTH / 2;
    const right = Math.max(...starts, ...ends) + CARD_WIDTH / 2;
    return [left, right].flatMap((localX) =>
      [-CARD_LENGTH / 2, CARD_LENGTH / 2].map((localZ) => {
        const { x, z } = inFrame(frame, localX, localZ);
        return { x, y: TABLE.feltY, z };
      }),
    );
  });
}

/**
 * Where each hand's badge floats, and the dealer's: on the hand's spot, past
 * its cards, with the hand's amount tag past its bet, so a split hand's badge
 * and tag move with it. Keys are hand ids, which stay the same from the round
 * to its summary. An empty seat's anchor is the middle of its box, or, while
 * a hand still lies there, that hand's amount tag, the nearest the players
 * if it was split. A taken seat's name goes on the near edge of its purse.
 */
export function handAnchors(view: PublicView): ReadonlyMap<AnchorKey, Anchor> {
  const anchors = new Map<AnchorKey, Anchor>();
  if (dealerCards(view).length > 0) {
    anchors.set("dealer", DEALER_BADGE_ANCHOR);
  }
  const bySeat = Map.groupBy(seatHands(view), (hand) => hand.seat);
  for (const [seat, hands] of bySeat) {
    const frame = seatFrame(seat);
    hands.forEach((hand, handPlace) => {
      const spotX = handSpotX(handPlace, hands.length);
      const badge = inFrame(frame, spotX, BADGE_LOCAL_Z);
      anchors.set(handAnchorKey(hand.id), {
        x: badge.x,
        y: BADGE_Y,
        z: badge.z,
      });
      const amount = inFrame(frame, spotX, AMOUNT_LOCAL_Z);
      anchors.set(amountAnchorKey(hand.id), {
        x: amount.x,
        y: BADGE_Y,
        z: amount.z,
      });
    });
  }
  for (const seat of SEAT_NUMBERS) {
    if (view.seats[seat] !== undefined) {
      const { x, z } = inFrame(purseFrame(seat), 0, NAME_LOCAL_Z);
      anchors.set(nameAnchorKey(seat), { x, y: BADGE_Y, z });
    } else {
      const [nearestTag] = (bySeat.get(seat) ?? [])
        .flatMap(({ id }) => anchors.get(amountAnchorKey(id)) ?? [])
        .toSorted((a, b) => b.z - a.z);
      anchors.set(sitAnchorKey(seat), nearestTag ?? boxAnchor(seat));
    }
  }
  return anchors;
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
