import { CENTS_PER_CREDIT } from "@game/blackjack/rules";
import type { SeatNumber } from "@game/blackjack/rules";
import { HOLE_CARD_INDEX } from "@game/blackjack/state";
import type { ClientEvent } from "@game/blackjack/view";

import { TABLE } from "@/lib/table";
import {
  CHIP_DENOMINATIONS,
  CHIP_THICKNESS,
  chipDenomination,
  chipLayerIndex,
  chipStack,
} from "@/scene/blackjack/chips";
import type { ChipDenomination } from "@/scene/blackjack/chips";
import type {
  ChipKey,
  Piece,
  PieceKey,
  PieceTarget,
} from "@/scene/blackjack/layout";
import {
  besidePose,
  chipSeat,
  dealerCardKey,
  DISCARD_POSE,
  handCardKey,
  isPurseKey,
  PAYOUT_LOCAL_X,
  pieceOf,
  pursePose,
  SHOE_POSE,
  stackPose,
  trayPose,
} from "@/scene/blackjack/layout";
import { FACE_DOWN_ROLL, LEVEL_PITCH } from "@/scene/blackjack/pose";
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
  trackDuration,
} from "@/scene/blackjack/timeline/tracks";
import {
  CHIP_MS,
  COLLECT_MS,
  COLLECT_STAGGER_MS,
  DEAL_DRAW_MS,
  DEAL_GLIDE_MS,
  DEAL_TURN_MS,
  FLIP_LIFT_MS,
  FLIP_MS,
  FLIP_SETTLE_MS,
  PAYOUT_HOLD_MS,
  PEEK_HOLD_MS,
  SLIDE_MS,
} from "@/scene/blackjack/timeline/timing";
import { CARD_WIDTH } from "@/scene/common/meshes/cards";

/**
 * How far out of the shoe's mouth a dealt card comes to lie: far enough that
 * it lies down clear of the front card and glides to every seat clear of the
 * shoe (shoeFootprint.test.ts).
 */
const DEAL_DRAW = 0.7;
/**
 * A dealt card glides this high over the felt, clear of the cards it passes,
 * and high enough that its lower edge stays out of the felt as it lies down.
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
 * Edge-on, a turning card reaches half its width below its centre, so it
 * rises a little more than that to clear the felt and the upcard it overlaps.
 */
const FLIP_LIFT = CARD_WIDTH / 2 + 0.05;
const HOLE_CARD = dealerCardKey(HOLE_CARD_INDEX);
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

/** Fast off the mouth, slowing into the slot. */
const DEAL_GLIDE_EASING = easeOutCubic;

/**
 * A dealt card leaves the shoe square to it, since a jittered card would
 * lean back into the cards behind the mouth, and takes on its jitter as it
 * glides, in step with the glide, so it doesn't turn as it settles.
 */
const DEAL_JITTER_IN: JitterIn = {
  atMs: DEAL_DRAW_MS,
  durationMs: DEAL_GLIDE_MS,
  easing: DEAL_GLIDE_EASING,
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
  /** How long the event lasts even with nothing moving. */
  readonly holdMs: number;
};

/**
 * As a dealer deals from a shoe: the card slides out of the mouth and lies
 * down face down just over the felt, speeding up, glides across the felt to
 * its slot, slowing down, so it never stops between, and turns face up
 * there. A card dealt face down stays so.
 */
function dealPath(target: Pose): Path {
  const glide: Segment = {
    to: { ...target, roll: FACE_DOWN_ROLL },
    durationMs: DEAL_GLIDE_MS,
    easing: DEAL_GLIDE_EASING,
  };
  const draw: Segment = {
    to: DRAWN_POSE,
    durationMs: DEAL_DRAW_MS,
    easing: easeInQuad,
  };
  if (target.roll === FACE_DOWN_ROLL) {
    return () => [draw, glide];
  }
  return () => [
    draw,
    glide,
    ...turnOverSegments(glide.to, target, DEAL_TURN_TIMING),
  ];
}

type TurnTiming = {
  readonly liftMs: number;
  readonly turnMs: number;
  readonly settleMs: number;
};

const FLIP_TIMING: TurnTiming = {
  liftMs: FLIP_LIFT_MS,
  turnMs: FLIP_MS,
  settleMs: FLIP_SETTLE_MS,
};

/** A deal's turn, quicker than the hole card's reveal: a quarter rising, half turning, a quarter settling. */
const DEAL_TURN_TIMING: TurnTiming = {
  liftMs: DEAL_TURN_MS / 4,
  turnMs: DEAL_TURN_MS / 2,
  settleMs: DEAL_TURN_MS / 4,
};

/** Rises clear of the felt and the cards under it, turns there, then settles. */
function turnOverSegments(
  from: Pose,
  target: Pose,
  timing: TurnTiming,
): ReadonlyArray<Segment> {
  const lifted = { ...from, y: from.y + FLIP_LIFT };
  return [
    { to: lifted, durationMs: timing.liftMs, easing: easeOutCubic },
    {
      to: { ...lifted, roll: target.roll },
      durationMs: timing.turnMs,
      easing: easeInOutCubic,
    },
    { to: target, durationMs: timing.settleMs, easing: easeInOutCubic },
  ];
}

function flipPath(target: Pose): Path {
  return (from) => turnOverSegments(from, target, FLIP_TIMING);
}

function slidePath(target: Pose, durationMs: number): Path {
  return () => [{ to: target, durationMs, easing: easeInOutCubic }];
}

/** Over the trough, then down into it. */
function intoRackPath(target: Pose): Path {
  return () => [
    {
      to: { ...target, y: RACK_CLEARANCE_Y },
      durationMs: CHIP_MS * (1 - RACK_DROP_SHARE),
      easing: easeInOutCubic,
    },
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

function enterMove(
  key: PieceKey,
  target: PieceTarget,
  fromPurse: (seat: SeatNumber, layer: number) => Pose,
): Move {
  const base = {
    key,
    kind: "enter",
    layer: target.layer,
    layerChange: null,
  } as const;
  if (key === "shoe") {
    // The shoe's next card appears in place when the shoe fills.
    return {
      ...base,
      piece: "card",
      delayMs: 0,
      from: target.pose,
      path: stayPut,
      jitterIn: null,
    };
  }
  if (isChipKey(key)) {
    const from = fromPurse(chipSeat(key), target.layer);
    return {
      ...base,
      piece: "chip",
      delayMs: 0,
      from,
      path: slidePath(target.pose, CHIP_MS),
      jitterIn: null,
    };
  }
  return {
    ...base,
    piece: "card",
    delayMs: 0,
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
    path: flipPath(to.pose),
    layer: to.layer,
    layerChange: { layer: to.layer, atMs: FLIP_LIFT_MS + FLIP_MS / 2 },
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
    path: isShoe ? stayPut : slidePath(DISCARD_POSE, COLLECT_MS),
    layer: target.layer,
    layerChange: null,
  };
}

type ChipDestination = "purse" | "tray";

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

function chipLeaveMove(
  key: ChipKey,
  target: PieceTarget,
  destination: ChipDestination,
  delayMs: number,
  toPurse: (seat: SeatNumber, layer: number) => Pose,
): Move {
  const index = chipIndex(key);
  return {
    key,
    kind: "leave",
    piece: "chip",
    delayMs,
    path:
      destination === "tray"
        ? intoRackPath(trayPose(chipDenomination(target.layer), index))
        : slidePath(toPurse(chipSeat(key), target.layer), CHIP_MS),
    layer: target.layer,
    layerChange: null,
  };
}

/**
 * Chips worth `paidCents` come out of the rack to beside the bet, wait there,
 * then go to the seat's purse.
 */
function payoutMoves(
  event: ClientEvent,
  seat: SeatNumber,
  paidCents: number,
  betBase: Pose,
  toPurse: (seat: SeatNumber, layer: number) => Pose,
): ReadonlyArray<Move> {
  const spot = besidePose(betBase, PAYOUT_LOCAL_X);
  return chipStack(paidCents).map((denomination, index): Move => {
    const rest = stackPose(spot, index);
    const from = trayPose(denomination, index);
    return {
      kind: "pass",
      piece: "chip",
      seed: `payout:${event.seq}:${index}`,
      from,
      delayMs: 0,
      path: () => [
        ...outOfRackSegments(from, rest),
        { to: rest, durationMs: PAYOUT_HOLD_MS, easing: easeInOutCubic },
        {
          to: toPurse(seat, chipLayerIndex(denomination)),
          durationMs: CHIP_MS,
          easing: easeInOutCubic,
        },
      ],
      layer: chipLayerIndex(denomination),
      layerChange: null,
    };
  });
}

/** Chips of one denomination in a seat's purse, top first. */
function purseColumn(
  layout: ReadonlyMap<PieceKey, PieceTarget>,
  seat: SeatNumber,
  denomination: ChipDenomination,
): ReadonlyArray<Pose> {
  const prefix = `purse:${seat}:${denomination}:`;
  return [...layout]
    .flatMap(([key, { pose }]) =>
      key.startsWith(prefix)
        ? [{ index: Number(key.slice(prefix.length)), pose }]
        : [],
    )
    .toSorted((a, b) => b.index - a.index)
    .map(({ pose }) => pose);
}

/** `count` chips' thickness above a chip. */
function above(pose: Pose, count: number): Pose {
  return { ...pose, y: pose.y + count * CHIP_THICKNESS };
}

/**
 * Where the `taken`th chip of a denomination leaves a purse or joins it:
 * down from the top of that denomination's column. Past it, change comes off
 * the top of the smallest larger denomination the purse holds, or else its
 * tallest column.
 */
function purseSpot(
  layout: ReadonlyMap<PieceKey, PieceTarget>,
  seat: SeatNumber,
  denomination: ChipDenomination,
  taken: number,
): Pose {
  const own = purseColumn(layout, seat, denomination);
  const spot = own[taken];
  if (spot !== undefined) {
    return spot;
  }
  const beyond = taken - own.length + 1;
  const larger = CHIP_DENOMINATIONS.filter((each) => each > denomination)
    .toReversed()
    .map((each) => purseColumn(layout, seat, each)[0]);
  const changeFrom = larger.find((top) => top !== undefined);
  if (changeFrom !== undefined) {
    return above(changeFrom, beyond);
  }
  const tops = CHIP_DENOMINATIONS.flatMap((each) =>
    purseColumn(layout, seat, each).slice(0, 1),
  );
  const tallest = tops.reduce<Pose | undefined>(
    (best, top) => (best === undefined || top.y > best.y ? top : best),
    undefined,
  );
  return tallest === undefined
    ? pursePose(seat, taken)
    : above(tallest, beyond);
}

/** Hands out a layout's purse spots one at a time, per seat and denomination. */
function purseSpots(
  layout: ReadonlyMap<PieceKey, PieceTarget>,
): (seat: SeatNumber, layer: number) => Pose {
  const taken = new Map<string, number>();
  return (seat, layer) => {
    const denomination = chipDenomination(layer);
    const id = `${seat}:${denomination}`;
    const count = taken.get(id) ?? 0;
    taken.set(id, count + 1);
    return purseSpot(layout, seat, denomination, count);
  };
}

/** When the last chip coming back to each seat's purse lands, after the event starts. */
type PurseArrivals = Map<SeatNumber, number>;

function noteArrival(
  arrivals: PurseArrivals,
  seat: SeatNumber,
  move: Move,
  from: Pose,
): void {
  const end = move.delayMs + trackDuration({ segments: move.path(from) });
  arrivals.set(seat, Math.max(arrivals.get(seat) ?? 0, end));
}

/**
 * A purse shows its new balance all at once, when the chips coming back to
 * it land, or at the start if nothing is coming back. Its chips appear,
 * vanish or shift columns in place.
 */
function purseMoves(
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
  arrivals: PurseArrivals,
): ReadonlyArray<Move> {
  const moves: Array<Move> = [];
  const atMs = (key: ChipKey) => arrivals.get(chipSeat(key)) ?? 0;
  for (const [key, target] of next) {
    if (!isPurseKey(key) || !isChipKey(key)) {
      continue;
    }
    const resting = current.get(key);
    const base = {
      key,
      piece: "chip",
      delayMs: atMs(key),
      layer: target.layer,
      layerChange: null,
    } as const;
    if (resting === undefined) {
      moves.push({
        ...base,
        kind: "enter",
        from: target.pose,
        path: stayPut,
        jitterIn: null,
      });
    } else if (!isSameTarget(resting, target)) {
      moves.push({
        ...base,
        kind: "move",
        path: slidePath(target.pose, CHIP_MS),
      });
    }
  }
  for (const [key, target] of current) {
    if (isPurseKey(key) && isChipKey(key) && !next.has(key)) {
      moves.push({
        key,
        kind: "leave",
        piece: "chip",
        delayMs: atMs(key),
        path: stayPut,
        layer: target.layer,
        layerChange: null,
      });
    }
  }
  return moves;
}

/**
 * How the table gets from where its pieces rest to the next layout: new cards
 * come from the shoe and new chips from their seat's purse, cards that leave
 * go to the discard and chips back to the purse or into the rack, the hole
 * card flips when it's revealed, a won hand is paid before its chips go back,
 * and the rest slide. Each purse then shows its new balance as its chips
 * land. The event decides how things move, never where they end up.
 */
export function choreograph(
  event: ClientEvent,
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
): Choreography {
  const moves: Array<Move> = [];
  const fromPurse = purseSpots(current);
  const toPurse = purseSpots(next);
  for (const [key, target] of next) {
    if (isPurseKey(key)) {
      continue;
    }
    const resting = current.get(key);
    if (resting === undefined) {
      moves.push(enterMove(key, target, fromPurse));
    } else if (event.type === "holeCardRevealed" && key === HOLE_CARD) {
      moves.push(flipMove(key, target));
    } else if (!isSameTarget(resting, target)) {
      moves.push(slideMove(key, resting, target));
    }
  }

  const leavingCards: Array<[PieceKey, PieceTarget]> = [];
  const leavingChips: Array<[ChipKey, PieceTarget]> = [];
  for (const [key, target] of current) {
    if (next.has(key) || isPurseKey(key)) {
      continue;
    }
    if (isChipKey(key)) {
      leavingChips.push([key, target]);
    } else {
      leavingCards.push([key, target]);
    }
  }
  leavingCards.forEach(([key, target], order) => {
    moves.push(cardLeaveMove(key, target, order));
  });

  const arrivals: PurseArrivals = new Map();
  const { lost, paidCents } = chipSettlement(event, leavingChips);
  const bet = leavingChips.find(([key]) => chipIndex(key) === 0);
  const isPaid = paidCents > 0 && bet !== undefined;
  if (isPaid) {
    const [betKey, { pose: betBase }] = bet;
    const seat = chipSeat(betKey);
    for (const move of payoutMoves(event, seat, paidCents, betBase, toPurse)) {
      moves.push(move);
      if (move.kind === "pass") {
        noteArrival(arrivals, seat, move, move.from);
      }
    }
  }
  // A paid bet waits for the chips paid beside it, then goes.
  const chipDelayMs = isPaid ? CHIP_MS + PAYOUT_HOLD_MS : 0;
  for (const [key, target] of leavingChips) {
    const destination: ChipDestination = lost.has(key) ? "tray" : "purse";
    const move = chipLeaveMove(key, target, destination, chipDelayMs, toPurse);
    moves.push(move);
    if (destination === "purse") {
      noteArrival(arrivals, chipSeat(key), move, target.pose);
    }
  }
  moves.push(...purseMoves(current, next, arrivals));

  return {
    moves,
    holdMs: event.type === "dealerPeeked" ? PEEK_HOLD_MS : 0,
  };
}
