import { TABLE } from "@/lib/table";
import type { TablePoint } from "@/lib/table";
import {
  CARD_REST_Y,
  FACE_DOWN_REST_Y,
} from "@/scene/blackjack/pieces/cardRests";
import { DEALER_FAN_X, SHOE_POSE } from "@/scene/blackjack/pieces/layout";
import {
  FACE_DOWN_ROLL,
  FACE_UP_ROLL,
  isFaceDown,
  LEVEL_PITCH,
} from "@/scene/common/meshes/pose";
import type { Pose } from "@/scene/common/meshes/pose";
import {
  CHIP_MS,
  COLLECT_SLIDE_MS,
  COLLECT_SWEEP_MS,
  DEAL_DRAW_MS,
  DEAL_PULL_MS,
  DEAL_RISE_MS,
  DEAL_SETTLE_MS,
  DEAL_TURN_MS,
  FLIP_MS,
  PEEK_HOLD_MS,
  PEEK_SLIDE_MS,
  REVEAL_PULL_MS,
} from "@/scene/blackjack/timeline/timing";
import {
  easeInOutCubic,
  easeInQuad,
  easeOutCubic,
  easeOutQuad,
  easeOutQuadStart,
  easeOutQuadTime,
  lerp,
  lerpPose,
  sampledSegments,
  smoothstep,
} from "@/scene/common/timeline/tracks";
import type { Segment } from "@/scene/common/timeline/tracks";
import type { Path } from "@/scene/common/timeline/moves";
import {
  CARD_LENGTH,
  CARD_THICKNESS,
  CARD_WIDTH,
} from "@/scene/common/meshes/cards";
import { CHIP_DIAMETER } from "@/scene/common/meshes/chipModel";

/**
 * How far out of the shoe's mouth a dealt card has lain down: far enough to
 * be clear of the front card as it turns level.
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
/** How far a collected card slides straight into the discard holder. */
const DISCARD_SLIDE = 1.42;
/** Which way it slides, as `Math.atan2(x, z)`: along its own diagonal, so it meets both of the holder's walls at once. */
const DISCARD_SLIDE_BEARING =
  TABLE.discardSpot.rotationY + Math.atan2(-CARD_WIDTH, -CARD_LENGTH);
/** Where the slide starts, clear of the holder and its lid. */
const DISCARD_ENTRY: TablePoint = {
  x: TABLE.discardSpot.x - DISCARD_SLIDE * Math.sin(DISCARD_SLIDE_BEARING),
  z: TABLE.discardSpot.z - DISCARD_SLIDE * Math.cos(DISCARD_SLIDE_BEARING),
};
/** The sweep's arc round the dealer's shoulder, up to where the slide starts. */
const SWEEP_END = aroundShoulder(DISCARD_ENTRY);
/** Swept round the arc, a card keeps its corner forward, as it slides in. */
const SWEEP_YAW = TABLE.discardSpot.rotationY - SWEEP_END.bearing;
/**
 * The shares of the sweep over which a card comes in to the arc, and goes
 * round it. It's on its way round first, so seat 1's cards pass in front of
 * the shoe.
 */
const SWEEP_IN = { from: 0.25, to: 0.9 } as const;
const SWEEP_ROUND = { from: 0.1, to: 1 } as const;
/** The share of the sweep by which a card from beyond the arc's end has gone round in front of the holder. */
const SWEEP_BACK = 0.6;
/** How a card picks up speed round the arc: its share of the way is its share of the time to this power. */
const SWEEP_ACCELERATION = 1.5;
/** The shares of the sweep by which a card is up and is face down, and from which it comes down to the pile's height. */
const COLLECT_RISEN = 0.25;
const COLLECT_TURN = { from: 0.03, to: 0.38 } as const;
const COLLECT_DESCENT = 0.55;
/** How far over the pile a card slides in, and the pile slides out: less than the lid leaves over a full shoe. */
const DISCARD_SLIDE_LIFT = 0.01;
/** The lowest a card's centre comes before it's past the peeker. */
const COLLECT_FLOOR_Y = TABLE.feltY + TABLE.peeker.height + 0.045;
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
/** A chip going into the rack or out of it passes this high, over the rack's rim. */
const RACK_CLEARANCE_Y = TABLE.feltY + 0.3;
/** The share of a rack move spent dropping into a trough or rising out of it. */
const RACK_DROP_SHARE = 0.3;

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
export function dealPath(target: Pose): Path {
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
export function revealPath(target: Pose): Path {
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
export function peekPath(from: Pose): ReadonlyArray<Segment> {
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

type ShoulderPoint = { readonly radius: number; readonly bearing: number };

/** A point's place round the dealer's shoulder. The bearing is `Math.atan2(x, z)`, so a yaw adds to it. */
function aroundShoulder({ x, z }: TablePoint): ShoulderPoint {
  const { sweepCentre } = TABLE;
  return {
    radius: Math.hypot(x - sweepCentre.x, z - sweepCentre.z),
    bearing: Math.atan2(x - sweepCentre.x, z - sweepCentre.z),
  };
}

/** The top card of a pile of discards at `pile`, slid out of the holder to where it's clear of the lid. */
export function discardEntryPose(pile: Pose): Pose {
  return { ...pile, ...DISCARD_ENTRY, y: pile.y + DISCARD_SLIDE_LIFT };
}

/**
 * Rises and turns face down as it comes in to the arc round the dealer's
 * shoulder, is swept round it to the height of the discards' top, then slides
 * under the holder's lid onto them. A card from beyond the arc's end goes
 * round before it comes in, so it passes in front of the holder.
 */
export function collectPath(target: Pose): Path {
  const entry = discardEntryPose(target);
  const entryY = Math.max(entry.y, COLLECT_FLOOR_Y);
  return (from) => {
    const start = aroundShoulder(from);
    const isBeyondEnd = start.bearing < SWEEP_END.bearing;
    const sweep = (progress: number) => {
      const first = isBeyondEnd
        ? partProgress(progress, 0, SWEEP_BACK)
        : partProgress(progress, SWEEP_IN.from, SWEEP_IN.to);
      const second =
        Math.max(
          (progress - SWEEP_ROUND.from) / (SWEEP_ROUND.to - SWEEP_ROUND.from),
          0,
        ) ** SWEEP_ACCELERATION;
      const [inward, round] = isBeyondEnd ? [second, first] : [first, second];
      const radius = lerp(start.radius, SWEEP_END.radius, inward);
      const bearing = lerp(start.bearing, SWEEP_END.bearing, round);
      const lift =
        partProgress(progress, 0, COLLECT_RISEN) *
        (1 - partProgress(progress, COLLECT_DESCENT, 1));
      return {
        to: {
          x: TABLE.sweepCentre.x + radius * Math.sin(bearing),
          y: lerp(from.y, entryY, smoothstep(progress)) + COLLECT_LIFT * lift,
          z: TABLE.sweepCentre.z + radius * Math.cos(bearing),
          yaw: lerp(from.yaw, bearing + SWEEP_YAW, first),
          roll: lerp(
            from.roll,
            FACE_DOWN_ROLL,
            partProgress(progress, COLLECT_TURN.from, COLLECT_TURN.to),
          ),
          pitch: LEVEL_PITCH,
        },
        jitterShare: 1 - first,
      };
    };
    return [
      ...sampledSegments(COLLECT_SWEEP_MS, sweep),
      {
        to: target,
        durationMs: COLLECT_SLIDE_MS,
        easing: easeOutQuad,
        jitterShare: 0,
      },
    ];
  };
}

export function slidePath(target: Pose, durationMs: number): Path {
  return () => [{ to: target, durationMs, easing: easeInOutCubic }];
}

/**
 * Over the trough, then down into it. A chip waiting `waitMs` for its
 * place waits over it, a chip higher for each chip's move it waits, so it
 * leaves its spot at once and clears the chips ahead of it.
 */
export function intoRackPath(target: Pose, waitMs = 0): Path {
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
export function outOfRackSegments(
  from: Pose,
  target: Pose,
): ReadonlyArray<Segment> {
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

export function stayPut(): ReadonlyArray<Segment> {
  return [];
}
