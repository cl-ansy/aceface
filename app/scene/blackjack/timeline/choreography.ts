import type { ClientEvent } from "@game/blackjack/view";

import type { CardKey, CardTarget } from "@/scene/blackjack/layout";
import {
  dealerCardKey,
  DISCARD_POSE,
  handCardKey,
  SHOE_POSE,
} from "@/scene/blackjack/layout";
import type { Pose } from "@/scene/blackjack/pose";
import type { LayerChange, Segment } from "@/scene/blackjack/timeline/tracks";
import { CARD_WIDTH } from "@/scene/common/meshes/cards";
import {
  easeInOutCubic,
  easeOutCubic,
  trackDuration,
} from "@/scene/blackjack/timeline/tracks";
import {
  COLLECT_MS,
  COLLECT_STAGGER_MS,
  DEAL_MS,
  FLIP_LIFT_MS,
  FLIP_MS,
  FLIP_SETTLE_MS,
  PEEK_HOLD_MS,
  SLIDE_MS,
} from "@/scene/blackjack/timeline/timing";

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

type MoveBase = {
  readonly key: CardKey;
  readonly delayMs: number;
  readonly path: (from: Pose) => ReadonlyArray<Segment>;
  readonly layer: number;
  readonly layerChange: LayerChange | null;
};

/**
 * One card's part in an event. An entering card is new to the table and
 * starts at `from`; a moving or leaving one starts where it rests. A leaving
 * card frees its instance when it lands.
 */
export type CardMove =
  | (MoveBase & { readonly kind: "enter"; readonly from: Pose })
  | (MoveBase & { readonly kind: "move" | "leave" });

export type Choreography = {
  readonly moves: ReadonlyArray<CardMove>;
  /** How long the event lasts even with nothing moving. */
  readonly holdMs: number;
};

function dealPath(target: Pose): (from: Pose) => ReadonlyArray<Segment> {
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

function flipPath(target: Pose): (from: Pose) => ReadonlyArray<Segment> {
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

function slidePath(target: Pose): () => ReadonlyArray<Segment> {
  return () => [{ to: target, durationMs: SLIDE_MS, easing: easeInOutCubic }];
}

function stayPut(): ReadonlyArray<Segment> {
  return [];
}

function collectPath(): ReadonlyArray<Segment> {
  return [{ to: DISCARD_POSE, durationMs: COLLECT_MS, easing: easeInOutCubic }];
}

function isSameTarget(a: CardTarget, b: CardTarget): boolean {
  return (
    a.layer === b.layer &&
    a.pose.x === b.pose.x &&
    a.pose.y === b.pose.y &&
    a.pose.z === b.pose.z &&
    a.pose.yaw === b.pose.yaw &&
    a.pose.roll === b.pose.roll
  );
}

/** Keys an event hands from one card to another, applied before the diff. */
export function renamedKeys(
  event: ClientEvent,
): ReadonlyArray<readonly [CardKey, CardKey]> {
  return event.type === "handSplit"
    ? [[handCardKey(event.hand, 1), handCardKey(event.newHand, 0)]]
    : [];
}

function enterMove(key: CardKey, target: CardTarget): CardMove {
  // The shoe's next card appears in place when the shoe fills.
  const isShoe = key === "shoe";
  return {
    key,
    kind: "enter",
    delayMs: 0,
    from: isShoe ? target.pose : SHOE_POSE,
    path: isShoe ? stayPut : dealPath(target.pose),
    layer: target.layer,
    layerChange: null,
  };
}

function slideMove(key: CardKey, from: CardTarget, to: CardTarget): CardMove {
  const path = slidePath(to.pose);
  return {
    key,
    kind: "move",
    delayMs: 0,
    path,
    layer: to.layer,
    layerChange:
      from.layer === to.layer
        ? null
        : { layer: to.layer, atMs: trackDuration({ segments: path() }) },
  };
}

/** The face shows from the middle of the half turn, while the card is edge-on. */
function flipMove(key: CardKey, to: CardTarget): CardMove {
  return {
    key,
    kind: "move",
    delayMs: 0,
    path: flipPath(to.pose),
    layer: to.layer,
    layerChange: { layer: to.layer, atMs: FLIP_LIFT_MS + FLIP_MS / 2 },
  };
}

function leaveMove(key: CardKey, target: CardTarget, order: number): CardMove {
  const isShoe = key === "shoe";
  return {
    key,
    kind: "leave",
    delayMs: isShoe ? 0 : order * COLLECT_STAGGER_MS,
    path: isShoe ? stayPut : collectPath,
    layer: target.layer,
    layerChange: null,
  };
}

/**
 * How the table gets from where its cards rest to the next layout: new cards
 * come from the shoe, cards that leave go to the discard, the hole card
 * flips when it's revealed, and the rest slide.
 * The event decides how things move, never where they end up.
 */
export function choreograph(
  event: ClientEvent,
  current: ReadonlyMap<CardKey, CardTarget>,
  next: ReadonlyMap<CardKey, CardTarget>,
): Choreography {
  const moves: Array<CardMove> = [];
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
  let leaving = 0;
  for (const [key, target] of current) {
    if (!next.has(key)) {
      moves.push(leaveMove(key, target, leaving));
      leaving += 1;
    }
  }
  return {
    moves,
    holdMs: event.type === "dealerPeeked" ? PEEK_HOLD_MS : 0,
  };
}
