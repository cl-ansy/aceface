import type { ClientEvent } from "@game/blackjack/view";

import { TABLE_HEIGHT } from "@/lib/constants";
import {
  chipDenomination,
  chipLayerIndex,
  chipStack,
} from "@/scene/blackjack/chips";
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
  PAYOUT_LOCAL_X,
  pieceOf,
  railPose,
  SHOE_POSE,
  stackPose,
  trayPose,
} from "@/scene/blackjack/layout";
import type { Pose } from "@/scene/blackjack/pose";
import type { LayerChange, Segment } from "@/scene/blackjack/timeline/tracks";
import {
  easeInOutCubic,
  easeOutCubic,
  trackDuration,
} from "@/scene/blackjack/timeline/tracks";
import {
  CHIP_MS,
  COLLECT_MS,
  COLLECT_STAGGER_MS,
  DEAL_MS,
  FLIP_LIFT_MS,
  FLIP_MS,
  FLIP_SETTLE_MS,
  PAYOUT_HOLD_MS,
  PEEK_HOLD_MS,
  SLIDE_MS,
} from "@/scene/blackjack/timeline/timing";
import { CARD_WIDTH } from "@/scene/common/meshes/cards";

/** How high a dealt card rises off the shoe before it flies to its slot. */
const DEAL_LIFT = 0.5;
/** The share of a deal spent rising off the shoe. */
const DEAL_LIFT_SHARE = 0.3;
/**
 * Edge-on, a turning card reaches half its width below its centre, so it
 * rises a little more than that to clear the felt and the upcard it overlaps.
 */
const FLIP_LIFT = CARD_WIDTH / 2 + 0.05;
const HOLE_CARD = dealerCardKey(1);
/** A chip going into the rack or out of it passes this high, over the rack's rim. */
const RACK_CLEARANCE_Y = TABLE_HEIGHT + 0.3;
/** The share of a rack move spent dropping into a trough or rising out of it. */
const RACK_DROP_SHARE = 0.3;

type Path = (from: Pose) => ReadonlyArray<Segment>;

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
 * on its way to the rail, has no place in any layout: it enters at `from`,
 * follows its path and frees its instance at the end.
 */
export type Move =
  | (MoveBase & {
      readonly kind: "enter";
      readonly key: PieceKey;
      readonly from: Pose;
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

function dealPath(target: Pose): Path {
  return (from) => [
    {
      to: { ...from, y: from.y + DEAL_LIFT },
      durationMs: DEAL_MS * DEAL_LIFT_SHARE,
      easing: easeOutCubic,
    },
    {
      to: target,
      durationMs: DEAL_MS * (1 - DEAL_LIFT_SHARE),
      easing: easeInOutCubic,
    },
  ];
}

function flipPath(target: Pose): Path {
  return (from) => {
    const lifted = { ...from, y: from.y + FLIP_LIFT };
    return [
      { to: lifted, durationMs: FLIP_LIFT_MS, easing: easeOutCubic },
      {
        to: { ...lifted, roll: target.roll },
        durationMs: FLIP_MS,
        easing: easeInOutCubic,
      },
      { to: target, durationMs: FLIP_SETTLE_MS, easing: easeInOutCubic },
    ];
  };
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

function enterMove(key: PieceKey, target: PieceTarget): Move {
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
    };
  }
  if (isChipKey(key)) {
    const from = railPose(chipSeat(key), chipIndex(key));
    return {
      ...base,
      piece: "chip",
      delayMs: 0,
      from,
      path: slidePath(target.pose, CHIP_MS),
    };
  }
  return {
    ...base,
    piece: "card",
    delayMs: 0,
    from: SHOE_POSE,
    path: dealPath(target.pose),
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

type ChipDestination = "rail" | "tray";

/** Where an event sends the chips it takes off the felt. */
function chipDestination(
  event: ClientEvent,
  key: ChipKey,
  stackSize: number,
): ChipDestination {
  switch (event.type) {
    case "handSettled":
      switch (event.result) {
        case "lose":
        case "bust":
          return "tray";
        case "surrender":
          // Half the bet is lost: the top half of the stack goes to the tray.
          return chipIndex(key) >= stackSize / 2 ? "tray" : "rail";
        default:
          return "rail";
      }
    case "roundEnded": {
      const seat = chipSeat(key);
      const insurance = event.summary.insurance.find(
        (each) => each.seat === seat,
      );
      return insurance && insurance.netCents < 0 ? "tray" : "rail";
    }
    default:
      return "rail";
  }
}

function chipLeaveMove(
  key: ChipKey,
  target: PieceTarget,
  destination: ChipDestination,
  delayMs: number,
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
        : slidePath(railPose(chipSeat(key), index), CHIP_MS),
    layer: target.layer,
    layerChange: null,
  };
}

/**
 * A won hand's payout: chips worth the net come from the tray to beside the
 * bet, wait there, then go to the rail with the bet.
 */
function payoutMoves(
  event: Extract<ClientEvent, { type: "handSettled" }>,
  betBase: Pose,
): ReadonlyArray<Move> {
  const spot = besidePose(betBase, PAYOUT_LOCAL_X);
  return chipStack(event.netCents).map((denomination, index): Move => {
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
          to: railPose(event.seat, index),
          durationMs: CHIP_MS,
          easing: easeInOutCubic,
        },
      ],
      layer: chipLayerIndex(denomination),
      layerChange: null,
    };
  });
}

/**
 * How the table gets from where its pieces rest to the next layout: new cards
 * come from the shoe and new chips from their seat's rail, cards that leave
 * go to the discard and chips to the rail or the tray, the hole card flips
 * when it's revealed, a won hand is paid before its chips go back, and the
 * rest slide. The event decides how things move, never where they end up.
 */
export function choreograph(
  event: ClientEvent,
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
): Choreography {
  const moves: Array<Move> = [];
  for (const [key, target] of next) {
    const resting = current.get(key);
    if (resting === undefined) {
      moves.push(enterMove(key, target));
    } else if (event.type === "holeCardRevealed" && key === HOLE_CARD) {
      moves.push(flipMove(key, target));
    } else if (!isSameTarget(resting, target)) {
      moves.push(slideMove(key, resting, target));
    }
  }

  const leavingCards: Array<[PieceKey, PieceTarget]> = [];
  const leavingChips: Array<[ChipKey, PieceTarget]> = [];
  for (const [key, target] of current) {
    if (next.has(key)) {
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

  const isWin = event.type === "handSettled" && event.netCents > 0;
  const betBase = leavingChips.find(([key]) => chipIndex(key) === 0)?.[1].pose;
  if (isWin && betBase !== undefined) {
    moves.push(...payoutMoves(event, betBase));
  }
  // A paid bet waits for its payout to arrive and goes back with it.
  const chipDelayMs = isWin ? CHIP_MS + PAYOUT_HOLD_MS : 0;
  for (const [key, target] of leavingChips) {
    const destination = chipDestination(event, key, leavingChips.length);
    moves.push(chipLeaveMove(key, target, destination, chipDelayMs));
  }

  return {
    moves,
    holdMs: event.type === "dealerPeeked" ? PEEK_HOLD_MS : 0,
  };
}
