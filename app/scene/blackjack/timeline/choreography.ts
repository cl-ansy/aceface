import {
  CENTS_PER_CREDIT,
  SEAT_NUMBERS,
  HOLE_CARD_INDEX,
} from "@aceface/engine/blackjack";
import type {
  SeatNumber,
  PublicView,
  ClientEvent,
} from "@aceface/engine/blackjack";

import type { ChipDenomination } from "@/lib/chips";
import { TABLE } from "@/lib/table";
import {
  CHIP_DIAMETER,
  CHIP_THICKNESS,
  chipDenomination,
  chipLayerIndex,
  chipStack,
  RACK_PLACES,
} from "@/scene/blackjack/chips";
import type {
  ChipKey,
  Piece,
  PieceKey,
  PieceTarget,
} from "@/scene/blackjack/layout";
import {
  besidePose,
  CARD_REST_Y,
  chipSeat,
  DEALER_FAN_X,
  dealerCardKey,
  DISCARD_POSE,
  FACE_DOWN_REST_Y,
  handCardKey,
  isPurseKey,
  PAYOUT_LOCAL_X,
  pieceOf,
  pursePose,
  SHOE_POSE,
  stackPose,
  tableLayout,
  trayPose,
} from "@/scene/blackjack/layout";
import { nextPurses } from "@/scene/blackjack/purse";
import type { Purse, PurseFlow } from "@/scene/blackjack/purse";
import {
  FACE_DOWN_ROLL,
  FACE_UP_ROLL,
  isFaceDown,
  LEVEL_PITCH,
} from "@/scene/blackjack/pose";
import type { Pose } from "@/scene/blackjack/pose";
import type {
  Easing,
  LayerChange,
  Segment,
} from "@/scene/blackjack/timeline/tracks";
import {
  easeInOutCubic,
  easeInQuad,
  easeOutCubic,
  easeOutQuad,
  easeOutQuadStart,
  easeOutQuadTime,
  lerpPose,
  sampledSegments,
  smoothstep,
  trackDuration,
} from "@/scene/blackjack/timeline/tracks";
import {
  CHIP_MS,
  COLLECT_LIFT_MS,
  COLLECT_SETTLE_MS,
  COLLECT_STAGGER_MS,
  COLLECT_TURN_MS,
  DEAL_DRAW_MS,
  DEAL_MS,
  DEAL_PULL_MS,
  DEAL_RISE_MS,
  DEAL_SETTLE_MS,
  DEAL_TURN_MS,
  FLIP_MS,
  PAYOUT_HOLD_MS,
  PEEK_HOLD_MS,
  PEEK_SLIDE_MS,
  REVEAL_PULL_MS,
  SLIDE_MS,
} from "@/scene/blackjack/timeline/timing";
import {
  CARD_LENGTH,
  CARD_THICKNESS,
  CARD_WIDTH,
} from "@/scene/common/meshes/cards";

/**
 * How far out of the shoe's mouth a dealt card has lain down: far enough to
 * be clear of the front card as it turns level (shoeFootprint.test.ts).
 */
const DEAL_DRAW = 0.7;
/**
 * How high over the felt a drawn card slides before it comes down: high
 * enough that its lower edge stays out of the felt as it lies down, and that
 * it clears a chip of first base's insurance.
 */
const DEAL_GLIDE_HEIGHT = 0.12;
/**
 * A dealt card out of the shoe, lying face down in front of the mouth at
 * glide height, DEAL_GLIDE_HEIGHT over the felt. The mouth is the shoe's -x,
 * turned by its yaw.
 */
export const DRAWN_POSE: Pose = {
  x: SHOE_POSE.x - DEAL_DRAW * Math.cos(SHOE_POSE.yaw),
  y: TABLE.feltY + DEAL_GLIDE_HEIGHT,
  z: SHOE_POSE.z + DEAL_DRAW * Math.sin(SHOE_POSE.yaw),
  yaw: SHOE_POSE.yaw,
  roll: FACE_DOWN_ROLL,
  pitch: LEVEL_PITCH,
};
/**
 * How far out of the mouth a drawn card is pulled onto the open felt, past
 * first base's insurance and short of second base's and the dealer's hand.
 */
const DEAL_PULL = 1.7;
/** A drawn card pulled onto the felt, face down, straight on from DRAWN_POSE, where the dealer takes it to deal. */
export const PULLED_POSE: Pose = {
  ...DRAWN_POSE,
  x: SHOE_POSE.x - DEAL_PULL * Math.cos(SHOE_POSE.yaw),
  y: FACE_DOWN_REST_Y,
  z: SHOE_POSE.z + DEAL_PULL * Math.sin(SHOE_POSE.yaw),
};
/**
 * The share of the pull a card slides at glide height, until it's past first
 * base's insurance, before it comes down onto the felt.
 */
const DEAL_PULL_LEVEL_SHARE = 0.9;
/** A drawn card past first base's insurance, about to come down. */
const PAST_INSURANCE_POSE: Pose = {
  ...lerpPose(DRAWN_POSE, PULLED_POSE, DEAL_PULL_LEVEL_SHARE),
  y: DRAWN_POSE.y,
};
const DEAL_PULL_LEVEL_MS =
  DEAL_PULL_MS * easeOutQuadTime(DEAL_PULL_LEVEL_SHARE);
/**
 * Edge-on, a turning card reaches half its width below its centre, so it
 * rises a little more than that to clear the felt and the cards it lands on.
 */
const FLIP_LIFT = CARD_WIDTH / 2 + 0.05;
/** A collected card rises enough to turn over the peeker too, which many of them pass. */
const COLLECT_LIFT = FLIP_LIFT + TABLE.peeker.height;
/** The hole card rises further, since it turns over as it comes back over the upcard. */
const REVEAL_LIFT = CARD_WIDTH / 2 + 0.12;
/** The share of its turn over which the hole card comes back over its slot, before it's down on the upcard. */
const FLIP_BACK_SHARE = 0.8;
/** How far right of its slot the hole card lies clear of the upcard, on its way under it and out again. */
const HOLE_PULL_X = 0.45;
/** Turned sideways, an index corner of a card leads as it slides left. */
const PEEK_YAW = Math.PI / 2;
const UPCARD_X = TABLE.dealerRow.x - DEALER_FAN_X / 2;
/** How far short of the slot's left and back walls the cards stop. */
const PEEK_GAP = { x: 0.025, z: 0.017 } as const;
const PEEK_X =
  TABLE.peeker.x + TABLE.peeker.slot.x + PEEK_GAP.x + CARD_LENGTH / 2;
const PEEK_Z =
  TABLE.peeker.z + TABLE.peeker.slot.z + PEEK_GAP.z + CARD_WIDTH / 2;
/** Between the two cards squared up, on top of the gap each keeps from what it rests on. */
const SQUARED_GAP = 0.002;
/** The upcard's centre while it lies square on the hole card. */
const SQUARED_UPCARD_Y =
  FACE_DOWN_REST_Y + (CARD_REST_Y - TABLE.feltY) + CARD_THICKNESS + SQUARED_GAP;
/** The share of the peek's way in the cards turn over, and the share they slide over at its end: past half, so the two overlap. */
const PEEK_TURN_SHARE = 0.66;
/**
 * The share of the way to its slot a dealt card covers as it rises, before
 * it turns: the rise's share of the two's time, so it travels as fast at the
 * turn's start as the rise's end.
 */
const DEAL_RISE_SHARE = DEAL_RISE_MS / (DEAL_RISE_MS + DEAL_TURN_MS);
const HOLE_CARD = dealerCardKey(HOLE_CARD_INDEX);
const UPCARD = dealerCardKey(0);
/** Two poses this close, in metres, stand on the same spot: they differ only by rounding. */
const SAME_SPOT = 1e-6;
/** A chip going into the rack or out of it passes this high, over the rack's rim. */
const RACK_CLEARANCE_Y = TABLE.feltY + 0.3;
/** The share of a rack move spent dropping into a trough or rising out of it. */
const RACK_DROP_SHARE = 0.3;

type Path = (from: Pose) => ReadonlyArray<Segment>;

/**
 * The stretch of an entering piece's track over which it takes on its
 * jitter, from none to all of it, counted from the track's start.
 */
export type JitterIn = {
  readonly atMs: number;
  readonly durationMs: number;
  readonly easing: Easing;
};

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

type MoveBase = {
  readonly piece: Piece;
  readonly delayMs: number;
  readonly path: Path;
  readonly layer: number;
  readonly layerChange: LayerChange | null;
};

/**
 * One piece's part in an event. An entering piece is new to the table and
 * starts at `from`; a moving or leaving one starts where it rests. A leaving
 * piece frees its instance when it lands. A passing piece, such as a payout
 * on its way to the purse, has no place in any layout: it enters at `from`,
 * follows its path and frees its instance at the end.
 */
export type Move =
  | (MoveBase & {
      readonly kind: "enter";
      readonly key: PieceKey;
      readonly from: Pose;
      /** Null for a piece jittered from the start. */
      readonly jitterIn: JitterIn | null;
    })
  | (MoveBase & { readonly kind: "move" | "leave"; readonly key: PieceKey })
  | (MoveBase & {
      readonly kind: "pass";
      readonly seed: string;
      readonly from: Pose;
    });

export type Choreography = {
  readonly moves: ReadonlyArray<Move>;
};

/**
 * As a dealer deals from a shoe, in two strokes. The card slides out of the
 * mouth and lies down face down, speeding up, then carries straight on past
 * first base's insurance and down onto the open felt, slowing to a stop. It
 * rises at once as it sets off for its slot, speeding up, and turns face up
 * as it travels the rest of the way, slowing down, so it never stops
 * between, then drops onto its slot from straight above, so it never passes
 * through the cards it lands on. The hole card stays face down on the felt,
 * stops beside the upcard and slides under it.
 */
function dealPath(target: Pose): Path {
  const over = isFaceDown(target)
    ? { ...target, x: target.x + HOLE_PULL_X }
    : { ...target, y: target.y + FLIP_LIFT };
  const setOff = {
    ...lerpPose(PULLED_POSE, over, DEAL_RISE_SHARE),
    y: over.y,
    roll: FACE_DOWN_ROLL,
  };
  return () => [
    { to: DRAWN_POSE, durationMs: DEAL_DRAW_MS, easing: easeInQuad },
    {
      to: PAST_INSURANCE_POSE,
      durationMs: DEAL_PULL_LEVEL_MS,
      easing: easeOutQuadStart(DEAL_PULL_LEVEL_SHARE),
    },
    {
      to: PULLED_POSE,
      durationMs: DEAL_PULL_MS - DEAL_PULL_LEVEL_MS,
      easing: easeOutQuad,
    },
    { to: setOff, durationMs: DEAL_RISE_MS, easing: easeInQuad },
    { to: over, durationMs: DEAL_TURN_MS, easing: easeOutQuad },
    { to: target, durationMs: DEAL_SETTLE_MS, easing: easeOutQuad },
  ];
}

/** How far along the part of a move between `start` and `end` of it is. */
function partProgress(progress: number, start: number, end: number): number {
  return smoothstep(
    Math.min(Math.max((progress - start) / (end - start), 0), 1),
  );
}

/**
 * The hole card slides out from under the upcard, then turns over as it
 * comes back, landing on it. Its height follows its turn, so it's never held
 * in the air.
 */
function revealPath(target: Pose): Path {
  return (from) => {
    const out = { ...from, x: from.x + HOLE_PULL_X };
    return [
      { to: out, durationMs: REVEAL_PULL_MS, easing: easeOutQuad },
      ...sampledSegments(FLIP_MS, (progress) => {
        // The sums below round, and a card a hair off its place slides
        // back to it on the next event.
        if (progress === 1) {
          return { to: target };
        }
        const turn = smoothstep(progress);
        const level = lerpPose(out, target, turn);
        const back = partProgress(progress, 0, FLIP_BACK_SHARE);
        return {
          to: {
            ...level,
            x: out.x + (target.x - out.x) * back,
            y: level.y + REVEAL_LIFT * Math.sin(Math.PI * turn),
          },
        };
      }),
    ];
  };
}

/**
 * The upcard and the hole card square up as they turn sideways and slide
 * under the peeker's hood as one, wait, and go back the way they came. The
 * slide starts before the turn ends, so they never stop between, and the turn
 * ends before they reach the hood.
 */
function peekPath(from: Pose): ReadonlyArray<Segment> {
  const isHole = isFaceDown(from);
  const turned = {
    ...from,
    x: UPCARD_X,
    y: isHole ? FACE_DOWN_REST_Y : SQUARED_UPCARD_Y,
    yaw: PEEK_YAW,
    roll: isHole ? FACE_DOWN_ROLL : FACE_UP_ROLL,
  };
  const wayIn = (progress: number) => {
    const turn = partProgress(progress, 0, PEEK_TURN_SHARE);
    const slide = partProgress(progress, 1 - PEEK_TURN_SHARE, 1);
    const pose = lerpPose(from, turned, turn);
    return {
      to: {
        ...pose,
        x: pose.x + (PEEK_X - turned.x) * slide,
        z: pose.z + (PEEK_Z - turned.z) * slide,
      },
      jitterShare: 1 - turn,
    };
  };
  return [
    ...sampledSegments(PEEK_SLIDE_MS, wayIn),
    { ...wayIn(1), durationMs: PEEK_HOLD_MS, easing: smoothstep },
    ...sampledSegments(PEEK_SLIDE_MS, (progress) => wayIn(1 - progress)),
  ];
}

/** Rises, turns face down as it travels to over the discard, then drops onto it. */
function collectPath(from: Pose): ReadonlyArray<Segment> {
  const lifted = { ...from, y: from.y + COLLECT_LIFT };
  return [
    { to: lifted, durationMs: COLLECT_LIFT_MS, easing: easeOutCubic },
    {
      to: { ...DISCARD_POSE, y: lifted.y },
      durationMs: COLLECT_TURN_MS,
      easing: easeInOutCubic,
    },
    {
      to: DISCARD_POSE,
      durationMs: COLLECT_SETTLE_MS,
      easing: easeInOutCubic,
    },
  ];
}

function slidePath(target: Pose, durationMs: number): Path {
  return () => [{ to: target, durationMs, easing: easeInOutCubic }];
}

/**
 * Over the trough, then down into it. A chip waiting `waitMs` for its
 * place waits over it, a chip higher for each chip's move it waits, so it
 * leaves its spot at once and clears the chips ahead of it.
 */
function intoRackPath(target: Pose, waitMs = 0): Path {
  const over = {
    ...target,
    y: RACK_CLEARANCE_Y + CHIP_DIAMETER * Math.ceil(waitMs / CHIP_MS),
  };
  return () => [
    {
      to: over,
      durationMs: CHIP_MS * (1 - RACK_DROP_SHARE),
      easing: easeInOutCubic,
    },
    ...(waitMs > 0
      ? [{ to: over, durationMs: waitMs, easing: easeInOutCubic }]
      : []),
    { to: target, durationMs: CHIP_MS * RACK_DROP_SHARE, easing: easeOutCubic },
  ];
}

/** Up out of the trough, then over to `target`. */
function outOfRackSegments(from: Pose, target: Pose): ReadonlyArray<Segment> {
  return [
    {
      to: { ...from, y: RACK_CLEARANCE_Y },
      durationMs: CHIP_MS * RACK_DROP_SHARE,
      easing: easeOutCubic,
    },
    {
      to: target,
      durationMs: CHIP_MS * (1 - RACK_DROP_SHARE),
      easing: easeInOutCubic,
    },
  ];
}

function stayPut(): ReadonlyArray<Segment> {
  return [];
}

function isSameTarget(a: PieceTarget, b: PieceTarget): boolean {
  return (
    a.layer === b.layer &&
    a.pose.x === b.pose.x &&
    a.pose.y === b.pose.y &&
    a.pose.z === b.pose.z &&
    a.pose.yaw === b.pose.yaw &&
    a.pose.roll === b.pose.roll
  );
}

function isChipKey(key: PieceKey): key is ChipKey {
  return pieceOf(key) === "chip";
}

function chipIndex(key: ChipKey): number {
  return Number(key.split(":").at(-1));
}

/** Keys an event hands from one card to another, applied before the diff. */
export function renamedKeys(
  event: ClientEvent,
): ReadonlyArray<readonly [PieceKey, PieceKey]> {
  return event.type === "handSplit"
    ? [[handCardKey(event.hand, 1), handCardKey(event.newHand, 0)]]
    : [];
}

function enterMove(key: PieceKey, target: PieceTarget): Move {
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
  };
}

function slideMove(key: PieceKey, from: PieceTarget, to: PieceTarget): Move {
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
function flipMove(key: PieceKey, to: PieceTarget): Move {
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
  };
}

function peekMove(key: PieceKey, { layer }: PieceTarget): Move {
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
): Move {
  const isShoe = key === "shoe";
  return {
    key,
    kind: "leave",
    piece: "card",
    delayMs: isShoe ? 0 : order * COLLECT_STAGGER_MS,
    path: isShoe ? stayPut : collectPath,
    layer: target.layer,
    layerChange: null,
  };
}

/**
 * The cards `next` no longer has, going to the discard one after another, the
 * last dealt first, so none rises through a card lying on it.
 */
export function cardLeaveMoves(
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
): ReadonlyArray<Move> {
  const moves: Array<Move> = [];
  for (const [key, target] of [...current].toReversed()) {
    if (!next.has(key) && !isChipKey(key)) {
      moves.push(cardLeaveMove(key, target, moves.length));
    }
  }
  return moves;
}

/** What an event does with the chips it takes off the felt. */
type ChipSettlement = {
  /** The chips that go into the rack. The rest go back to the purse. */
  readonly lost: ReadonlySet<ChipKey>;
  /**
   * What the dealer puts beside the bet before it goes: a win's payout, or
   * change when a surrendered bet's chips don't split into the half it loses.
   */
  readonly paidCents: number;
};

const NOTHING_SETTLED: ChipSettlement = { lost: new Set(), paidCents: 0 };

/**
 * The chips of a surrendered bet worth the half it loses, largest first, or
 * null when they don't add up to it.
 */
function surrenderedChips(
  chips: ReadonlyArray<readonly [ChipKey, PieceTarget]>,
  lostCents: number,
): ReadonlySet<ChipKey> | null {
  const lost = new Set<ChipKey>();
  let owedCents = lostCents;
  const largestFirst = chips.toSorted(
    ([keyA, a], [keyB, b]) =>
      chipDenomination(b.layer) - chipDenomination(a.layer) ||
      chipIndex(keyB) - chipIndex(keyA),
  );
  for (const [key, target] of largestFirst) {
    const cents = chipDenomination(target.layer) * CENTS_PER_CREDIT;
    if (cents <= owedCents) {
      lost.add(key);
      owedCents -= cents;
    }
  }
  return owedCents === 0 ? lost : null;
}

function chipSettlement(
  event: ClientEvent,
  chips: ReadonlyArray<readonly [ChipKey, PieceTarget]>,
): ChipSettlement {
  const every = new Set(chips.map(([key]) => key));
  switch (event.type) {
    case "handSettled":
      switch (event.result) {
        case "lose":
        case "bust":
          return { lost: every, paidCents: 0 };
        case "surrender": {
          const lost = surrenderedChips(chips, -event.netCents);
          return lost === null
            ? { lost: every, paidCents: event.creditCents }
            : { lost, paidCents: 0 };
        }
        default:
          return { lost: new Set(), paidCents: Math.max(event.netCents, 0) };
      }
    case "insuranceSettled":
      return event.netCents < 0
        ? { lost: every, paidCents: 0 }
        : { lost: new Set(), paidCents: event.netCents };
    default:
      return NOTHING_SETTLED;
  }
}

/** A box chip leaving the felt along `path`. */
function chipLeaveMove(
  key: ChipKey,
  target: PieceTarget,
  delayMs: number,
  path: Path,
): Move {
  return {
    key,
    kind: "leave",
    piece: "chip",
    delayMs,
    path,
    layer: target.layer,
    layerChange: null,
  };
}

/** Where a payout stands beside a bet: past its second stack, if it has one. */
function payoutSpot(
  betBase: Pose,
  leaving: ReadonlyArray<readonly [ChipKey, PieceTarget]>,
): Pose {
  const beside = besidePose(betBase, PAYOUT_LOCAL_X);
  const taken = leaving.some(
    ([, { pose }]) =>
      Math.abs(pose.x - beside.x) < SAME_SPOT &&
      Math.abs(pose.z - beside.z) < SAME_SPOT,
  );
  return taken ? besidePose(betBase, 2 * PAYOUT_LOCAL_X) : beside;
}

/**
 * The `index`th chip of a payout: out of the rack to beside the bet at
 * `spot`, where it waits, then to its spot in the seat's purse, or back into
 * the rack for change when the purse can't stand it.
 */
function payoutMove(
  event: ClientEvent,
  index: number,
  denomination: ChipDenomination,
  from: RackSpot,
  spot: Pose,
  home: Pose | RackSpot,
): Move & { readonly kind: "pass" } {
  const rest = stackPose(spot, index);
  return {
    kind: "pass",
    piece: "chip",
    seed: `payout:${event.seq}:${index}`,
    from: from.pose,
    delayMs: from.waitMs,
    path: () => [
      ...outOfRackSegments(from.pose, rest),
      { to: rest, durationMs: PAYOUT_HOLD_MS, easing: easeInOutCubic },
      ...("waitMs" in home
        ? intoRackPath(home.pose, home.waitMs)(rest)
        : [{ to: home, durationMs: CHIP_MS, easing: easeInOutCubic }]),
    ],
    layer: chipLayerIndex(denomination),
    layerChange: null,
  };
}

/** What an event does to the chips in the boxes. */
type BoxChipChanges = {
  readonly entering: ReadonlyArray<readonly [ChipKey, PieceTarget]>;
  readonly leaving: ReadonlyArray<readonly [ChipKey, PieceTarget]>;
  readonly lost: ReadonlySet<ChipKey>;
  /** The leaving bet's bottom chip, when the dealer pays chips beside it. */
  readonly paidBeside: readonly [ChipKey, PieceTarget] | undefined;
  readonly paidCents: number;
};

/** A box chip whose key passes to a chip of another value, as when a bet changes. */
function isSwappedChip(
  key: PieceKey,
  resting: PieceTarget,
  target: PieceTarget,
): boolean {
  return isChipKey(key) && !isPurseKey(key) && resting.layer !== target.layer;
}

function boxChipChanges(
  event: ClientEvent,
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
): BoxChipChanges {
  const entering: Array<readonly [ChipKey, PieceTarget]> = [];
  for (const [key, target] of next) {
    const resting = current.get(key);
    if (
      isChipKey(key) &&
      !isPurseKey(key) &&
      (resting === undefined || isSwappedChip(key, resting, target))
    ) {
      entering.push([key, target]);
    }
  }
  const leaving: Array<readonly [ChipKey, PieceTarget]> = [];
  for (const [key, target] of current) {
    const after = next.get(key);
    if (
      isChipKey(key) &&
      !isPurseKey(key) &&
      (after === undefined || isSwappedChip(key, target, after))
    ) {
      leaving.push([key, target]);
    }
  }
  const { lost, paidCents } = chipSettlement(event, leaving);
  const bet = leaving.find(([key]) => chipIndex(key) === 0);
  return {
    entering,
    leaving,
    lost,
    paidBeside: paidCents > 0 ? bet : undefined,
    paidCents,
  };
}

/**
 * The chips each seat's purse pays into its boxes in an event, and the
 * chips it gets back: its bets' chips that aren't lost, and any payout.
 */
export function purseFlows(
  event: ClientEvent,
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
): ReadonlyMap<SeatNumber, PurseFlow> {
  const { entering, leaving, lost, paidBeside, paidCents } = boxChipChanges(
    event,
    current,
    next,
  );
  const flows = new Map<
    SeatNumber,
    { out: Array<ChipDenomination>; back: Array<ChipDenomination> }
  >();
  const flowOf = (key: ChipKey) => {
    const seat = chipSeat(key);
    const flow = flows.get(seat) ?? { out: [], back: [] };
    flows.set(seat, flow);
    return flow;
  };
  for (const [key, target] of entering) {
    flowOf(key).out.push(chipDenomination(target.layer));
  }
  for (const [key, target] of leaving) {
    if (!lost.has(key)) {
      flowOf(key).back.push(chipDenomination(target.layer));
    }
  }
  if (paidBeside !== undefined) {
    flowOf(paidBeside[0]).back.push(...chipStack(paidCents));
  }
  return flows;
}

/**
 * The purses after an event, and where everything rests then: each purse
 * pays for the chips its boxes take, gets back the chips that come home,
 * and colours up once the round has ended.
 */
export function layoutAfter(
  event: ClientEvent,
  current: ReadonlyMap<PieceKey, PieceTarget>,
  view: PublicView,
  purses: ReadonlyMap<SeatNumber, Purse>,
): {
  readonly layout: ReadonlyMap<PieceKey, PieceTarget>;
  readonly purses: ReadonlyMap<SeatNumber, Purse>;
} {
  const flows = purseFlows(event, current, tableLayout(view, purses));
  const after = nextPurses(purses, flows, view, event);
  return { layout: tableLayout(view, after), purses: after };
}

function purseId(seat: SeatNumber, denomination: ChipDenomination): string {
  return `${seat}:${denomination}`;
}

/**
 * Purse chips in one layout and not the other, by seat and value: bottom
 * first, the order chips arrive in, or top first, the order they leave in.
 */
function purseChipsMissing(
  from: ReadonlyMap<PieceKey, PieceTarget>,
  other: ReadonlyMap<PieceKey, PieceTarget>,
  order: "bottomFirst" | "topFirst",
): Map<string, Array<readonly [ChipKey, PieceTarget]>> {
  const missing = new Map<string, Array<readonly [ChipKey, PieceTarget]>>();
  for (const [key, target] of from) {
    if (isChipKey(key) && isPurseKey(key) && !other.has(key)) {
      const id = purseId(chipSeat(key), chipDenomination(target.layer));
      missing.set(id, [...(missing.get(id) ?? []), [key, target]]);
    }
  }
  for (const chips of missing.values()) {
    chips.sort(([a], [b]) =>
      order === "bottomFirst"
        ? chipIndex(a) - chipIndex(b)
        : chipIndex(b) - chipIndex(a),
    );
  }
  return missing;
}

/** A purse chip new to a layout, where a chip coming home lands. */
type Landing = { readonly key: ChipKey; readonly pose: Pose };

/**
 * Hands out the spots where chips coming home land in a layout's purses:
 * the purse's new chips of their value, bottom first per seat, so a chip
 * that lands later lands higher. A chip with
 * none left gets none, since the purse paid it straight out again or broke
 * it for change. It notes when each spot is landed on.
 */
function purseLandings(
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
) {
  const arriving = purseChipsMissing(next, current, "bottomFirst");
  const taken = new Map<string, number>();
  const landedMs = new Map<ChipKey, number>();
  return {
    take: (seat: SeatNumber, layer: number): Landing | undefined => {
      const id = purseId(seat, chipDenomination(layer));
      const count = taken.get(id) ?? 0;
      const chip = arriving.get(id)?.[count];
      if (chip === undefined) {
        return undefined;
      }
      taken.set(id, count + 1);
      return { key: chip[0], pose: chip[1].pose };
    },
    land: (key: ChipKey, atMs: number) => {
      landedMs.set(key, atMs);
    },
    landedMs,
  };
}

/** A place in the rack's troughs, and how long a chip waits for it. */
type RackSpot = { readonly pose: Pose; readonly waitMs: number };

/** Hands out a place in the rack's troughs to a chip of `denomination` due there at `atMs`. */
type RackPlaces = (denomination: ChipDenomination, atMs: number) => RackSpot;

/**
 * Hands out places in the rack's troughs for the chips an event takes in or
 * gives out: the first of a value's RACK_PLACES with no other chip due
 * within a chip's move of `atMs`, or, when every one has, the one free
 * soonest, and how long the chip waits for it.
 */
function rackSpots(): RackPlaces {
  const visits = new Map<string, Array<number>>();
  return (denomination, atMs) => {
    let place = 0;
    let soonest = Number.POSITIVE_INFINITY;
    for (let candidate = 0; candidate < RACK_PLACES; candidate++) {
      let at = atMs;
      for (const visit of (
        visits.get(`${denomination}:${candidate}`) ?? []
      ).toSorted((a, b) => a - b)) {
        if (Math.abs(at - visit) < CHIP_MS) {
          at = visit + CHIP_MS;
        }
      }
      if (at < soonest) {
        place = candidate;
        soonest = at;
      }
      if (at === atMs) {
        break;
      }
    }
    const id = `${denomination}:${place}`;
    visits.set(id, [...(visits.get(id) ?? []), soonest]);
    return { pose: trayPose(denomination, place), waitMs: soonest - atMs };
  };
}

/** A chip new to a box, sliding there from the purse. */
function boxChipEnterMove(key: ChipKey, target: PieceTarget, from: Pose): Move {
  return {
    key,
    kind: "enter",
    piece: "chip",
    delayMs: 0,
    from,
    path: slidePath(target.pose, CHIP_MS),
    layer: target.layer,
    layerChange: null,
    jitterIn: null,
  };
}

/** The top of a seat's tallest purse column, or where its purse stands if it has none. */
function purseTop(
  layout: ReadonlyMap<PieceKey, PieceTarget>,
  seat: SeatNumber,
): Pose {
  let top: Pose | undefined;
  for (const [key, { pose }] of layout) {
    if (
      isChipKey(key) &&
      isPurseKey(key) &&
      chipSeat(key) === seat &&
      (top === undefined || pose.y > top.y)
    ) {
      top = pose;
    }
  }
  return top ?? pursePose(seat, 0);
}

function moveEndMs(move: Move, from: Pose): number {
  return move.delayMs + trackDuration({ segments: move.path(from) });
}

/**
 * A purse's chips that move to new places slide there first, clearing the
 * spots its new chips take. A new chip a chip coming home lands on shows
 * as it lands. For a seat trading at the rack the rest come out of it once
 * every chip going in has, at `rackClearMs`, and otherwise show in place
 * once the chips coming home have landed and the chips it paid have slid
 * off.
 */
function purseMoves(
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
  landedMs: ReadonlyMap<ChipKey, number>,
  paying: ReadonlySet<SeatNumber>,
  trading: ReadonlySet<SeatNumber>,
  fromRack: RackPlaces,
  rackClearMs: number,
): ReadonlyArray<Move> {
  const moves: Array<Move> = [];
  const clearing = new Set<SeatNumber>(paying);
  for (const [key, target] of next) {
    const resting = current.get(key);
    if (
      isChipKey(key) &&
      isPurseKey(key) &&
      resting !== undefined &&
      !isSameTarget(resting, target)
    ) {
      clearing.add(chipSeat(key));
      moves.push({
        key,
        kind: "move",
        piece: "chip",
        delayMs: 0,
        path: slidePath(target.pose, CHIP_MS),
        layer: target.layer,
        layerChange: null,
      });
    }
  }
  const lastLandingMs = new Map<SeatNumber, number>();
  for (const [key, atMs] of landedMs) {
    const seat = chipSeat(key);
    lastLandingMs.set(seat, Math.max(lastLandingMs.get(seat) ?? 0, atMs));
  }
  const clearMs = (seat: SeatNumber) => (clearing.has(seat) ? CHIP_MS : 0);
  for (const chips of purseChipsMissing(
    next,
    current,
    "bottomFirst",
  ).values()) {
    for (const [key, target] of chips) {
      const seat = chipSeat(key);
      const base = {
        key,
        kind: "enter",
        piece: "chip",
        layer: target.layer,
        layerChange: null,
        jitterIn: null,
      } as const;
      const landed = landedMs.get(key);
      if (landed !== undefined || !trading.has(seat)) {
        moves.push({
          ...base,
          delayMs:
            landed ?? Math.max(clearMs(seat), lastLandingMs.get(seat) ?? 0),
          from: target.pose,
          path: stayPut,
        });
      } else {
        // Out of the rack once the rack is clear, landing no sooner than the
        // chips coming home below it.
        const outMs = Math.max(
          rackClearMs,
          CHIP_MS,
          (lastLandingMs.get(seat) ?? 0) - CHIP_MS,
        );
        const { pose: from, waitMs } = fromRack(
          chipDenomination(target.layer),
          outMs,
        );
        moves.push({
          ...base,
          delayMs: outMs + waitMs,
          from,
          path: () => outOfRackSegments(from, target.pose),
        });
      }
    }
  }
  return moves;
}

function creditsBySeat(
  chips: ReadonlyArray<readonly [ChipKey, PieceTarget]>,
): ReadonlyMap<SeatNumber, number> {
  const credits = new Map<SeatNumber, number>();
  for (const [key, { layer }] of chips) {
    const seat = chipSeat(key);
    credits.set(seat, (credits.get(seat) ?? 0) + chipDenomination(layer));
  }
  return credits;
}

function hasPurse(
  layout: ReadonlyMap<PieceKey, PieceTarget>,
  seat: SeatNumber,
): boolean {
  return [...layout.keys()].some(
    (key) => isChipKey(key) && isPurseKey(key) && chipSeat(key) === seat,
  );
}

/** Takes the first chip of `chips` that `matches`, if any. */
function takeChip(
  chips: Array<readonly [ChipKey, PieceTarget]>,
  matches: (key: ChipKey, target: PieceTarget) => boolean,
): readonly [ChipKey, PieceTarget] | undefined {
  const index = chips.findIndex(([key, target]) => matches(key, target));
  return index === -1 ? undefined : chips.splice(index, 1)[0];
}

/**
 * How the table gets from where its pieces rest to the next layout: new cards
 * come from the shoe, and new chips in a box slide from their seat's purse,
 * off a chip of their value where it holds one, while the purse's chips
 * change in place. A colour up trades its chips at the rack. Cards that
 * leave go to the discard and chips back to the purse or into the rack, the
 * hole card flips when it's revealed, a won hand is paid before its chips go
 * back, and the rest slide. A chip coming home lands on a chip new to the
 * purse; one the purse pays straight back out stays in the box as the new
 * chip, and one it breaks for change goes in place.
 * The event decides how things move, never where they end up.
 */
export function choreograph(
  event: ClientEvent,
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
): Choreography {
  const moves: Array<Move> = [];
  const changes = boxChipChanges(event, current, next);
  const fromRack = rackSpots();
  const landings = purseLandings(current, next);
  const vanish = ([key, target]: readonly [ChipKey, PieceTarget]) => {
    moves.push(chipLeaveMove(key, target, 0, stayPut));
  };
  // When each chip going into the rack is in, so none comes out over it.
  const rackInEnds: Array<number> = [];
  const intoTheRack = (
    [key, target]: readonly [ChipKey, PieceTarget],
    delayMs: number,
  ): Move => {
    const { pose: into, waitMs } = fromRack(
      chipDenomination(target.layer),
      delayMs + CHIP_MS,
    );
    const move = chipLeaveMove(
      key,
      target,
      delayMs,
      intoRackPath(into, waitMs),
    );
    rackInEnds.push(moveEndMs(move, target.pose));
    return move;
  };

  // Seats whose chips go into the rack for others: at a colour up, a
  // credit's fresh break, or for change when the purse can't stand the
  // chips it gets or pays.
  const coloursUp = event.type === "roundEnded";
  const trading = new Set<SeatNumber>(coloursUp ? SEAT_NUMBERS : []);
  if (event.type === "seatCredited") {
    trading.add(event.seat);
  }

  // A paid bet waits for the chips paid beside it, then goes. Each chip
  // coming home takes the lowest new spot left in its purse in the order
  // they land, so none lands over a gap.
  const { paidBeside, paidCents } = changes;
  const chipDelayMs = paidBeside !== undefined ? CHIP_MS + PAYOUT_HOLD_MS : 0;
  const payouts: Array<Move> = [];
  const goingHome: Array<Move> = [];
  const keptInBox: Array<readonly [ChipKey, PieceTarget]> = [];
  const homecoming: Array<{
    readonly seat: SeatNumber;
    readonly layer: number;
    readonly landsMs: number;
    readonly settle: (landing: Landing | undefined) => void;
  }> = [];
  if (paidBeside !== undefined) {
    const [betKey, { pose: betBase }] = paidBeside;
    const seat = chipSeat(betKey);
    const spot = payoutSpot(betBase, changes.leaving);
    chipStack(paidCents).forEach((denomination, index) => {
      const from = fromRack(denomination, 0);
      const payout = (home: Pose | RackSpot) =>
        payoutMove(event, index, denomination, from, spot, home);
      const lands = payout(stackPose(spot, index));
      homecoming.push({
        seat,
        layer: lands.layer,
        landsMs: moveEndMs(lands, lands.from),
        settle: (landing) => {
          if (landing === undefined) {
            trading.add(seat);
            const back = payout(
              fromRack(denomination, moveEndMs(lands, lands.from)),
            );
            payouts.push(back);
            rackInEnds.push(moveEndMs(back, back.from));
            return;
          }
          const move = payout(landing.pose);
          payouts.push(move);
          landings.land(landing.key, moveEndMs(move, move.from));
        },
      });
    });
  }
  for (const [key, target] of changes.leaving) {
    if (changes.lost.has(key)) {
      goingHome.push(intoTheRack([key, target], chipDelayMs));
      continue;
    }
    const seat = chipSeat(key);
    // A player who left, with no purse and no bet coming in, takes their
    // chips with them.
    const departed =
      !hasPurse(next, seat) &&
      !changes.entering.some(([chip]) => chipSeat(chip) === seat);
    const slide = (to: Pose) =>
      chipLeaveMove(key, target, chipDelayMs, slidePath(to, CHIP_MS));
    const lands = slide(pursePose(seat, 0));
    homecoming.push({
      seat,
      layer: target.layer,
      landsMs: moveEndMs(lands, target.pose),
      settle: (landing) => {
        if (landing === undefined && !departed) {
          keptInBox.push([key, target]);
          return;
        }
        const move = slide(landing?.pose ?? pursePose(seat, 0));
        goingHome.push(move);
        if (landing !== undefined) {
          landings.land(landing.key, moveEndMs(move, target.pose));
        }
      },
    });
  }
  for (const chip of homecoming.toSorted((a, b) => a.landsMs - b.landsMs)) {
    chip.settle(landings.take(chip.seat, chip.layer));
  }

  // A bet's chips come straight off the purse, or stay in the box from the
  // chips going back, which change in place.
  const leavingPurse = [
    ...purseChipsMissing(current, next, "topFirst").values(),
  ].flat();
  const paidCredits = creditsBySeat([...leavingPurse, ...keptInBox]);
  // A chip with none of the purse's or the box's to come from, change for
  // a chip broken, comes off the top of the purse's tallest column.
  const fromPurse = new Map<ChipKey, Pose>();
  const offTheTop = new Map<SeatNumber, number>();
  for (const [key, target] of changes.entering) {
    const seat = chipSeat(key);
    const sameSeat = (chip: ChipKey) => chipSeat(chip) === seat;
    const sameChip = (chip: ChipKey, { layer }: PieceTarget) =>
      sameSeat(chip) && layer === target.layer;
    const source =
      takeChip(keptInBox, sameChip) ??
      takeChip(leavingPurse, sameChip) ??
      takeChip(keptInBox, sameSeat) ??
      takeChip(leavingPurse, sameSeat);
    if (source !== undefined) {
      vanish(source);
      fromPurse.set(key, source[1].pose);
      continue;
    }
    const above = (offTheTop.get(seat) ?? 0) + 1;
    offTheTop.set(seat, above);
    const top = purseTop(current, seat);
    fromPurse.set(key, { ...top, y: top.y + above * CHIP_THICKNESS });
  }
  // What a purse pays, with the chips coming home it pays straight back out,
  // that its boxes and its change don't draw goes into the rack.
  const drawnCredits = creditsBySeat([
    ...changes.entering,
    ...[...purseChipsMissing(next, current, "bottomFirst").values()]
      .flat()
      .filter(([key]) => !landings.landedMs.has(key)),
  ]);
  for (const seat of SEAT_NUMBERS) {
    if ((paidCredits.get(seat) ?? 0) > (drawnCredits.get(seat) ?? 0)) {
      trading.add(seat);
    }
  }
  // A chip coming home the purse can't stand goes into the rack for change,
  // unless a new bet is going out that draws it all, which it's change for.
  const betting = new Set(changes.entering.map(([key]) => chipSeat(key)));
  for (const chip of keptInBox) {
    const [key] = chip;
    const seat = chipSeat(key);
    if (betting.has(seat) && !trading.has(seat)) {
      vanish(chip);
      continue;
    }
    trading.add(seat);
    goingHome.push(intoTheRack(chip, chipDelayMs));
  }
  for (const chip of leavingPurse) {
    if (trading.has(chipSeat(chip[0]))) {
      moves.push(intoTheRack(chip, 0));
    } else {
      vanish(chip);
    }
  }

  // A chip goes before one of another value takes its key.
  moves.push(...payouts, ...goingHome);
  for (const [key, target] of next) {
    if (isPurseKey(key)) {
      continue;
    }
    const resting = current.get(key);
    if (resting === undefined || isSwappedChip(key, resting, target)) {
      moves.push(
        isChipKey(key)
          ? boxChipEnterMove(
              key,
              target,
              fromPurse.get(key) ?? purseTop(current, chipSeat(key)),
            )
          : enterMove(key, target),
      );
    } else if (event.type === "holeCardRevealed" && key === HOLE_CARD) {
      moves.push(flipMove(key, target));
    } else if (
      event.type === "dealerPeeked" &&
      (key === HOLE_CARD || key === UPCARD)
    ) {
      moves.push(peekMove(key, target));
    } else if (
      event.type === "cardDealt" &&
      key === UPCARD &&
      !isSameTarget(resting, target)
    ) {
      // It lifts for the hole card as that reaches it.
      moves.push({
        ...slideMove(key, resting, target),
        delayMs: DEAL_MS - DEAL_SETTLE_MS - SLIDE_MS,
      });
    } else if (event.type === "holeCardRevealed" && key === UPCARD) {
      moves.push({
        ...slideMove(key, resting, target),
        delayMs: REVEAL_PULL_MS,
      });
    } else if (!isSameTarget(resting, target)) {
      moves.push(slideMove(key, resting, target));
    }
  }

  moves.push(...cardLeaveMoves(current, next));

  const rackClearMs = Math.max(0, ...rackInEnds);
  moves.push(
    ...purseMoves(
      current,
      next,
      landings.landedMs,
      betting,
      trading,
      fromRack,
      rackClearMs,
    ),
  );

  return { moves };
}
