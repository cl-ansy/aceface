import { describe, expect, it } from "vitest";

import { POCKETS, SPIN_MS } from "@aceface/engine/roulette";
import type { Pocket } from "@aceface/engine/roulette";

import { pocketAngle, ROULETTE_TABLE } from "@/lib/rouletteTable";
import {
  createSpin,
  restAzimuth,
  restFrame,
} from "@/scene/roulette/timeline/spin";
import type { BallPosition } from "@/scene/roulette/timeline/spin";
import {
  BALL_LANDS_MS,
  WHEEL_STOPS_MS,
} from "@/scene/roulette/timeline/timing";

const DEGREE = Math.PI / 180;
const FULL_TURN = 2 * Math.PI;
const FRAME_MS = 16;
/** Rounding, in the units of the table and in radians. */
const TINY = 1e-9;
/** The farthest the ball or the wheel can turn in a frame, a little over the ball's 400 degrees a second. */
const MAX_TURN = 420 * DEGREE * (FRAME_MS / 1000);
/** The farthest the ball can move in or out, or up or down, in a frame. */
const MAX_STEP = 0.09;
// A pocket is 9.5 degrees wide, and the ball leaves it this much to spare.
const OVER_POCKET = 1.2 * DEGREE;
const EARLIER_POCKETS: ReadonlyArray<Pocket | null> = [
  null,
  "0",
  "00",
  "8",
  "17",
  "36",
];

const SPINS = EARLIER_POCKETS.flatMap((earlier) =>
  POCKETS.map((pocket) => ({
    earlier,
    pocket,
    from: restFrame(earlier).wheelAngle,
    spin: createSpin(restFrame(earlier).wheelAngle, pocket),
  })),
);

const TIMES = Array.from(
  { length: Math.ceil(WHEEL_STOPS_MS / FRAME_MS) + 1 },
  (_, index) => Math.min(index * FRAME_MS, WHEEL_STOPS_MS),
);

/** How far apart two angles are, whichever way round. */
function apart(a: number, b: number): number {
  const turn = Math.abs(a - b) % FULL_TURN;
  return Math.min(turn, FULL_TURN - turn);
}

type Moment = { readonly wheelAngle: number; readonly ball: BallPosition };

function momentsOf({ spin }: (typeof SPINS)[number]): ReadonlyArray<Moment> {
  return TIMES.map((time) => {
    const { wheelAngle, ball } = spin.frameAt(time);
    if (ball === null) {
      throw new Error("A spin always has its ball");
    }
    return { wheelAngle, ball };
  });
}

const ALL_MOMENTS = SPINS.map(momentsOf);

/** The most `measure` comes to between one frame and the next, over every spin. */
function largestStep(measure: (a: Moment, b: Moment) => number): number {
  return Math.max(
    ...ALL_MOMENTS.map((moments) =>
      Math.max(
        ...moments
          .slice(1)
          .map((moment, index) => measure(moments[index] ?? moment, moment)),
      ),
    ),
  );
}

describe("a spin", () => {
  it("starts with the wheel where it stood", () => {
    const errors = SPINS.map(({ spin, from }) =>
      apart(spin.frameAt(0).wheelAngle, from),
    );

    expect(Math.max(...errors)).toBeLessThan(TINY);
  });

  it("has the ball lie in the middle of its pocket when it lands", () => {
    const errors = SPINS.map(({ spin, pocket }) => {
      const { wheelAngle, ball } = spin.frameAt(BALL_LANDS_MS);
      return apart(ball?.angle ?? Number.NaN, wheelAngle + pocketAngle(pocket));
    });

    expect(Math.max(...errors)).toBeLessThan(TINY);
  });

  it("has the ball lie at the bottom of its pocket when it lands", () => {
    const { ball } = createSpin(0, "17").frameAt(BALL_LANDS_MS);
    const { radius, y } = ROULETTE_TABLE.ball.path.at(-1)!;

    expect(Math.hypot((ball?.radius ?? 0) - radius, (ball?.y ?? 0) - y)).toBe(
      0,
    );
  });

  it("ends as a snapshot with the same number rests", () => {
    const errors = SPINS.map(({ spin, pocket }) => {
      const played = spin.frameAt(WHEEL_STOPS_MS);
      const rested = restFrame(pocket);
      return Math.max(
        Math.abs(played.wheelAngle - rested.wheelAngle),
        Math.abs(
          (played.ball?.angle ?? Number.NaN) -
            (rested.ball?.angle ?? Number.NaN),
        ),
      );
    });

    expect(Math.max(...errors)).toBeLessThan(TINY);
  });

  it("clears every deflector on the way down", () => {
    const { spacing, clearance, minRadius, maxRadius } =
      ROULETTE_TABLE.deflectors;
    const fromDeflector = ALL_MOMENTS.flat()
      .filter(
        ({ ball }) => ball.radius >= minRadius && ball.radius <= maxRadius,
      )
      .map(({ ball }) => {
        const past = ((ball.angle % spacing) + spacing) % spacing;
        return Math.min(past, spacing - past);
      });

    expect(Math.min(...fromDeflector)).toBeGreaterThan(clearance);
  });

  it("keeps the ball over the dividers while it's off its pocket's middle", () => {
    const { path, dividerY } = ROULETTE_TABLE.ball;
    const lows = SPINS.flatMap(({ pocket }, index) =>
      (ALL_MOMENTS[index] ?? [])
        .filter(
          ({ ball, wheelAngle }) =>
            ball.radius < path[1]!.radius &&
            apart(ball.angle, wheelAngle + pocketAngle(pocket)) > OVER_POCKET,
        )
        .map(({ ball }) => ball.y),
    );

    expect(Math.min(...lows)).toBeGreaterThanOrEqual(dividerY);
  });

  it("never has the ball drop below the pocket's floor", () => {
    // Its height is the same in every spin.
    const heights = (ALL_MOMENTS[0] ?? []).map(({ ball }) => ball.y);

    expect(Math.min(...heights)).toBeGreaterThanOrEqual(
      ROULETTE_TABLE.ball.path.at(-1)!.y,
    );
  });

  it("turns the ball without a jump", () => {
    const step = largestStep((a, b) => Math.abs(b.ball.angle - a.ball.angle));

    expect(step).toBeLessThan(MAX_TURN);
  });

  it("moves the ball in and down without a jump", () => {
    const step = largestStep((a, b) =>
      Math.hypot(b.ball.radius - a.ball.radius, b.ball.y - a.ball.y),
    );

    expect(step).toBeLessThan(MAX_STEP);
  });

  it("turns the wheel without a jump", () => {
    const step = largestStep((a, b) => Math.abs(b.wheelAngle - a.wheelAngle));

    expect(step).toBeLessThan(MAX_TURN);
  });

  it("never turns the wheel back", () => {
    const back = largestStep((a, b) => a.wheelAngle - b.wheelAngle);

    expect(back).toBeLessThanOrEqual(0);
  });

  it("stops the wheel inside the time the engine gives a spin", () => {
    expect(WHEEL_STOPS_MS).toBeLessThanOrEqual(SPIN_MS);
  });
});

describe("restAzimuth", () => {
  it("stops every number at the front, toward the layout", () => {
    const elsewhere = POCKETS.filter(
      (pocket) => Math.abs(restAzimuth(pocket) / DEGREE - 40) > 20,
    );

    expect(elsewhere).toEqual([]);
  });
});

describe("restFrame", () => {
  it("has no ball before the first spin", () => {
    expect(restFrame(null).ball).toBeNull();
  });

  it("turns the number to where it stops", () => {
    const { wheelAngle } = restFrame("8");

    expect(apart(wheelAngle + pocketAngle("8"), restAzimuth("8"))).toBeLessThan(
      TINY,
    );
  });
});
