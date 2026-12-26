import type { Pocket } from "@aceface/engine/roulette";

import { pocketAngle, ROULETTE_TABLE } from "@/lib/rouletteTable";
import type { BallPathPoint } from "@/lib/rouletteTable";
import { hashSeed, seededRandom } from "@/scene/common/timeline/random";
import { easeInQuad, easeOutQuad, lerp } from "@/scene/common/timeline/tracks";
import {
  BALL_DROPS_MS,
  BALL_HOPS_MS,
  BALL_IN_POCKET_MS,
  BALL_LANDS_MS,
  BALL_ON_WHEEL_MS,
  BALL_OVER_POCKET_MS,
  HOP_MS,
  WHEEL_SLOWS_MS,
  WHEEL_STOPS_MS,
  WHEEL_UP_TO_SPEED_MS,
} from "@/scene/roulette/timeline/timing";

/** The ball's centre: its angle round the wheel's axis, as `pocketAngle` is measured, whatever the wheel's turn. */
export type BallPosition = BallPathPoint & { readonly angle: number };

export type SpinFrame = {
  readonly wheelAngle: number;
  /** Null before the table's first spin. */
  readonly ball: BallPosition | null;
};

export type Spin = {
  readonly pocket: Pocket;
  /** Where the wheel and the ball are this long after the spin started. */
  frameAt(elapsedMs: number): SpinFrame;
};

const DEGREE = Math.PI / 180;
const FULL_TURN = 2 * Math.PI;
const SECOND_MS = 1000;

// The winning pocket stops here, at the front and toward the layout, where
// the turret never hides it.
const REST_AZIMUTH = 40 * DEGREE;
const REST_AZIMUTH_SPREAD = 20 * DEGREE;

/** About how far the wheel turns. The turn that stops it at its pocket is within half a turn of this. */
const WHEEL_TURN = 765 * DEGREE;

const BALL_START_SPEED = 400 * DEGREE;
/** About how fast the ball leaves the groove. Reaching the middle of a gap takes up to 23 degrees a second more or less. */
const BALL_DROP_SPEED = 100 * DEGREE;

const HOP_START_RADIUS = 2.25;
const HOP_LANDING_Y = 9.395;
const HOPS = [
  { durationMs: HOP_MS[0], height: 0.3, landingRadius: 2.09 },
  { durationMs: HOP_MS[1], height: 0.16, landingRadius: 2.05 },
  { durationMs: HOP_MS[2], height: 0.08, landingRadius: 2.07 },
] as const;
const BOUNCE_HEIGHT = 0.03;

function pathPoint(index: number): BallPathPoint {
  const point = ROULETTE_TABLE.ball.path[index];
  if (point === undefined) {
    throw new Error(`The ball's path has no point ${index}`);
  }
  return point;
}

const GROOVE = pathPoint(0);
const BOWL_FOOT = pathPoint(1);
const SLOPE_FOOT = pathPoint(2);
const IN_POCKET = pathPoint(3);

/** The point on the wheel's slope where the hops start. */
const HOP_START: BallPathPoint = {
  radius: HOP_START_RADIUS,
  y: lerp(
    BOWL_FOOT.y,
    SLOPE_FOOT.y,
    (BOWL_FOOT.radius - HOP_START_RADIUS) /
      (BOWL_FOOT.radius - SLOPE_FOOT.radius),
  ),
};

function between(
  from: BallPathPoint,
  to: BallPathPoint,
  amount: number,
): BallPathPoint {
  return {
    radius: lerp(from.radius, to.radius, amount),
    y: lerp(from.y, to.y, amount),
  };
}

/** How far through a stretch of the spin this moment is, from 0 to 1. */
function progressOf(elapsedMs: number, startMs: number, endMs: number): number {
  return Math.min(Math.max((elapsedMs - startMs) / (endMs - startMs), 0), 1);
}

/** How high an arc of this height is, part of the way over it. */
function arc(height: number, progress: number): number {
  return 4 * height * progress * (1 - progress);
}

function hopPoint(elapsedMs: number): BallPathPoint {
  let startMs = BALL_HOPS_MS;
  let from = HOP_START;
  for (const { durationMs, height, landingRadius } of HOPS) {
    const to = { radius: landingRadius, y: HOP_LANDING_Y };
    if (elapsedMs < startMs + durationMs) {
      const progress = progressOf(elapsedMs, startMs, startMs + durationMs);
      const { radius, y } = between(from, to, progress);
      return { radius, y: y + arc(height, progress) };
    }
    startMs += durationMs;
    from = to;
  }
  const { radius, y } = between(
    from,
    IN_POCKET,
    easeInQuad(progressOf(elapsedMs, startMs, BALL_IN_POCKET_MS)),
  );
  const bounce = progressOf(elapsedMs, BALL_IN_POCKET_MS, BALL_LANDS_MS);
  return { radius, y: y + arc(BOUNCE_HEIGHT, bounce) };
}

/** How far out and how high the ball is. It's the same in every spin. */
function ballPoint(elapsedMs: number): BallPathPoint {
  if (elapsedMs < BALL_ON_WHEEL_MS) {
    return between(
      GROOVE,
      BOWL_FOOT,
      easeInQuad(progressOf(elapsedMs, BALL_DROPS_MS, BALL_ON_WHEEL_MS)),
    );
  }
  if (elapsedMs < BALL_HOPS_MS) {
    return between(
      BOWL_FOOT,
      HOP_START,
      easeOutQuad(progressOf(elapsedMs, BALL_ON_WHEEL_MS, BALL_HOPS_MS)),
    );
  }
  return hopPoint(elapsedMs);
}

/** When the falling ball is this far out, by the easing `ballPoint` drops it with. */
function dropTimeMs(radius: number): number {
  const progress = Math.sqrt(
    (GROOVE.radius - radius) / (GROOVE.radius - BOWL_FOOT.radius),
  );
  return lerp(BALL_DROPS_MS, BALL_ON_WHEEL_MS, progress);
}

/** When the ball is halfway through the deflectors. */
const PASSES_DEFLECTORS_MS =
  (dropTimeMs(ROULETTE_TABLE.deflectors.maxRadius) +
    dropTimeMs(ROULETTE_TABLE.deflectors.minRadius)) /
  2;

/** The angle nearest `near` that's a whole number of `period`s from `angle`. */
function nearest(angle: number, near: number, period: number): number {
  return angle + Math.round((near - angle) / period) * period;
}

/** How long at full speed would turn the wheel as far as it has by this moment. */
function secondsAtFullSpeed(elapsedMs: number): number {
  const speedingUp = Math.min(elapsedMs, WHEEL_UP_TO_SPEED_MS);
  const steady =
    Math.min(Math.max(elapsedMs, WHEEL_UP_TO_SPEED_MS), WHEEL_SLOWS_MS) -
    WHEEL_UP_TO_SPEED_MS;
  const slowsForMs = WHEEL_STOPS_MS - WHEEL_SLOWS_MS;
  const slowing =
    (easeOutQuad(progressOf(elapsedMs, WHEEL_SLOWS_MS, WHEEL_STOPS_MS)) *
      slowsForMs) /
    2;
  return (
    (speedingUp ** 2 / (2 * WHEEL_UP_TO_SPEED_MS) + steady + slowing) /
    SECOND_MS
  );
}

const SECONDS_IN_ALL = secondsAtFullSpeed(WHEEL_STOPS_MS);

/** Where a pocket stops, from the pocket alone, so every client and every way of getting there agree. */
export function restAzimuth(pocket: Pocket): number {
  const random = seededRandom(hashSeed(pocket));
  return REST_AZIMUTH + (random() * 2 - 1) * REST_AZIMUTH_SPREAD;
}

/** The wheel and the ball at rest on a number, or as they are before the first spin. */
export function restFrame(pocket: Pocket | null): SpinFrame {
  if (pocket === null) {
    return { wheelAngle: 0, ball: null };
  }
  const angle = restAzimuth(pocket);
  return {
    wheelAngle: angle - pocketAngle(pocket),
    ball: { angle, ...IN_POCKET },
  };
}

/**
 * A spin from a wheel at rest at `fromAngle` that ends with the ball in
 * `pocket`. The wheel turns with rising angles and the ball runs the other
 * way. From BALL_ON_WHEEL_MS the ball's angle is counted from its pocket's,
 * and what's left of that dies away, so it lands there whatever it did before.
 */
export function createSpin(fromAngle: number, pocket: Pocket): Spin {
  const { wheelAngle: endAngle } = restFrame(pocket);
  const turn = nearest(endAngle - fromAngle, WHEEL_TURN, FULL_TURN);
  const wheelSpeed = turn / SECONDS_IN_ALL;
  const wheelAngleAt = (elapsedMs: number) =>
    endAngle - turn + wheelSpeed * secondsAtFullSpeed(elapsedMs);

  const slidesForSeconds = (BALL_OVER_POCKET_MS - BALL_ON_WHEEL_MS) / SECOND_MS;
  const boardsAtAngle = wheelAngleAt(BALL_ON_WHEEL_MS) + pocketAngle(pocket);
  // The ball's speed as it starts sliding `travel` to its pocket. It comes
  // down the bowl at the same speed, or it would jerk as it boards the wheel.
  const dropSpeedFor = (travel: number) =>
    (2 * travel) / slidesForSeconds - wheelSpeed;
  const beforeBoarding = (BALL_ON_WHEEL_MS - PASSES_DEFLECTORS_MS) / SECOND_MS;
  const passingAngle = (travel: number) =>
    boardsAtAngle + travel + dropSpeedFor(travel) * beforeBoarding;

  const usualTravel = ((BALL_DROP_SPEED + wheelSpeed) * slidesForSeconds) / 2;
  const { spacing } = ROULETTE_TABLE.deflectors;
  const usualAngle = passingAngle(usualTravel);
  const gapAngle = nearest(spacing / 2, usualAngle, spacing);
  const travel =
    usualTravel +
    (gapAngle - usualAngle) / (1 + (2 * beforeBoarding) / slidesForSeconds);
  const dropSpeed = dropSpeedFor(travel);
  const dropsAtAngle =
    boardsAtAngle +
    travel +
    (dropSpeed * (BALL_ON_WHEEL_MS - BALL_DROPS_MS)) / SECOND_MS;

  function ballAngleAt(elapsedMs: number): number {
    if (elapsedMs < BALL_DROPS_MS) {
      const left = (BALL_DROPS_MS - elapsedMs) / SECOND_MS;
      const speed = lerp(
        dropSpeed,
        BALL_START_SPEED,
        (BALL_DROPS_MS - elapsedMs) / BALL_DROPS_MS,
      );
      return dropsAtAngle + (left * (speed + dropSpeed)) / 2;
    }
    if (elapsedMs < BALL_ON_WHEEL_MS) {
      return (
        dropsAtAngle - (dropSpeed * (elapsedMs - BALL_DROPS_MS)) / SECOND_MS
      );
    }
    const progress = progressOf(
      elapsedMs,
      BALL_ON_WHEEL_MS,
      BALL_OVER_POCKET_MS,
    );
    return (
      wheelAngleAt(elapsedMs) +
      pocketAngle(pocket) +
      travel * (1 - progress) ** 2
    );
  }

  return {
    pocket,
    frameAt: (elapsedMs) => ({
      wheelAngle: wheelAngleAt(elapsedMs),
      ball: { angle: ballAngleAt(elapsedMs), ...ballPoint(elapsedMs) },
    }),
  };
}
