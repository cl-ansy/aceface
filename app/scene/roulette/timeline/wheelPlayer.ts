import type { Pocket } from "@aceface/engine/roulette";

import { createSpin, restFrame } from "@/scene/roulette/timeline/spin";
import type { Spin, SpinFrame } from "@/scene/roulette/timeline/spin";
import { WHEEL_STOPS_MS } from "@/scene/roulette/timeline/timing";

type ScheduledSpin = { readonly spin: Spin; readonly start: number };

/** Plays spins one after another, each from where the one before stops. */
export function createWheelPlayer() {
  let resting = restFrame(null);
  const spins: Array<ScheduledSpin> = [];

  function rest(pocket: Pocket | null): void {
    spins.length = 0;
    resting = restFrame(pocket);
  }

  return {
    rest,

    /** Spins to a pocket from `start`, once every spin before it has stopped. */
    start(pocket: Pocket, start: number): void {
      const last = spins.at(-1);
      const { wheelAngle } =
        last === undefined ? resting : restFrame(last.spin.pocket);
      spins.push({ spin: createSpin(wheelAngle, pocket), start });
    },

    /** Goes straight to where the last spin ends. */
    finish(): void {
      const last = spins.at(-1);
      if (last !== undefined) {
        rest(last.spin.pocket);
      }
    },

    frame(now: number): SpinFrame {
      while (spins[0] && spins[0].start + WHEEL_STOPS_MS <= now) {
        resting = restFrame(spins[0].spin.pocket);
        spins.shift();
      }
      const current = spins[0];
      return current === undefined || now < current.start
        ? resting
        : current.spin.frameAt(now - current.start);
    },

    /** When the wheel has stopped for good, or null when no spin is left to play. */
    stopsAt(): number | null {
      const last = spins.at(-1);
      return last === undefined ? null : last.start + WHEEL_STOPS_MS;
    },
  };
}

export type WheelPlayer = ReturnType<typeof createWheelPlayer>;
