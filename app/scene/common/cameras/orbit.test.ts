import { describe, expect, it } from "vitest";

import { TABLE } from "@/lib/table";
import {
  AZIMUTH_LIMIT,
  homeMove,
  MIN_DISTANCE,
  railAzimuth,
  START_DISTANCE,
} from "@/scene/common/cameras/orbit";

// camera-controls scales the distance by 0.95 per unit of dolly, and one
// wheel notch in Chrome on Windows and Linux (deltaY 100 in pixel mode) is
// 100 / 30 units. On a Mac it's 100 / 10.
const WHEEL_NOTCH_SCALE = 0.95 ** (100 / 30);
const WHEEL_NOTCHES_IN = 2;
const START_DISTANCES = Object.values(START_DISTANCE);

describe("AZIMUTH_LIMIT", () => {
  it.each(TABLE.cupHolders)("reaches the cup holder at %o", (cupHolder) => {
    expect(Math.abs(railAzimuth(cupHolder))).toBeLessThan(AZIMUTH_LIMIT);
  });
});

describe("orbitPose", () => {
  it.each(START_DISTANCES)(
    "lets the wheel go two notches in from %d",
    (startDistance) => {
      const distance = startDistance * WHEEL_NOTCH_SCALE ** WHEEL_NOTCHES_IN;

      expect(distance).toBeGreaterThanOrEqual(MIN_DISTANCE);
    },
  );
});

describe("homeMove", () => {
  const SEAT_HOME = { azimuth: 0.5 };
  const OTHER_SEAT_HOME = { azimuth: -0.5 };

  it("lands the first known home at once", () => {
    expect(homeMove(undefined, SEAT_HOME, false)).toEqual({
      transition: false,
    });
  });

  it("swings to a changed home", () => {
    expect(homeMove(SEAT_HOME, OTHER_SEAT_HOME, false)).toEqual({
      transition: true,
    });
  });

  it("lands a changed home at once under reduced motion", () => {
    expect(homeMove(SEAT_HOME, OTHER_SEAT_HOME, true)).toEqual({
      transition: false,
    });
  });

  it("goes back to the same azimuth for a new home", () => {
    expect(homeMove(SEAT_HOME, { ...SEAT_HOME }, false)).toEqual({
      transition: true,
    });
  });

  it("leaves the camera for an unchanged home", () => {
    expect(homeMove(SEAT_HOME, SEAT_HOME, false)).toBeNull();
  });

  it("leaves the camera while the home isn't known", () => {
    expect(homeMove(SEAT_HOME, undefined, false)).toBeNull();
  });
});
