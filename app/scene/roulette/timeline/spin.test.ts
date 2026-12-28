import { describe, expect, it } from "vitest";

import { POCKETS, SPIN_MS } from "@aceface/engine/roulette";
import type { Pocket } from "@aceface/engine/roulette";

import { pocketAngle } from "@/lib/rouletteTable";
import {
  createSpin,
  restAzimuth,
  restFrame,
} from "@/scene/roulette/timeline/spin";
import {
  BALL_LANDS_MS,
  WHEEL_STOPS_MS,
} from "@/scene/roulette/timeline/timing";

const FULL_TURN = 2 * Math.PI;
/** Rounding, in the units of the table and in radians. */
const TINY = 1e-9;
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

/** How far apart two angles are, whichever way round. */
function apart(a: number, b: number): number {
  const turn = Math.abs(a - b) % FULL_TURN;
  return Math.min(turn, FULL_TURN - turn);
}

describe("a spin", () => {
  it("has the ball lie in the middle of its pocket when it lands", () => {
    const errors = SPINS.map(({ spin, pocket }) => {
      const { wheelAngle, ball } = spin.frameAt(BALL_LANDS_MS);
      return apart(ball?.angle ?? Number.NaN, wheelAngle + pocketAngle(pocket));
    });

    expect(Math.max(...errors)).toBeLessThan(TINY);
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

  it("stops the wheel inside the time the engine gives a spin", () => {
    expect(WHEEL_STOPS_MS).toBeLessThanOrEqual(SPIN_MS);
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
