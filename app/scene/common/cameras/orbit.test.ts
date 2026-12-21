import { MathUtils, Spherical } from "three";
import { describe, expect, it } from "vitest";

import { TABLE } from "@/lib/table";
import {
  AZIMUTH_LIMIT,
  cameraPosition,
  DEFAULT_AZIMUTH,
  FOCAL_OFFSET_Y,
  homeMove,
  MAX_DISTANCE,
  MAX_POLAR,
  MIN_DISTANCE,
  MIN_POLAR,
  orbitPose,
  railAzimuth,
  START_DISTANCE,
  START_POLAR,
} from "@/scene/common/cameras/orbit";

const CENTRE_CUP_HOLDER = TABLE.cupHolders[3]!;
const SEAT_3_BOX = TABLE.bettingBoxes[2]!;
// TableCamera's near plane, so the rail can't cut into the view.
const RAIL_CLEARANCE = 0.5;
// camera-controls scales the distance by 0.95 per unit of dolly, and one
// wheel notch in Chrome on Windows and Linux (deltaY 100 in pixel mode) is
// 100 / 30 units. On a Mac it's 100 / 10.
const WHEEL_NOTCH_SCALE = 0.95 ** (100 / 30);
const WHEEL_NOTCHES_IN = 2;
const START_DISTANCES = Object.values(START_DISTANCE);

function railEndAzimuth(): number {
  const dz = TABLE.dealerEdgeZ - TABLE.railCentre.z;
  return Math.atan2(Math.sqrt(TABLE.railFrontRadius ** 2 - dz ** 2), dz);
}

describe("railAzimuth", () => {
  it("puts the centre seat at azimuth 0", () => {
    expect(railAzimuth(CENTRE_CUP_HOLDER)).toBeCloseTo(0);
  });
});

describe("AZIMUTH_LIMIT", () => {
  it.each(TABLE.cupHolders)("reaches the cup holder at %o", (cupHolder) => {
    expect(Math.abs(railAzimuth(cupHolder))).toBeLessThan(AZIMUTH_LIMIT);
  });

  it("stops short of the rail's ends", () => {
    expect(AZIMUTH_LIMIT).toBeLessThan(railEndAzimuth());
  });
});

describe("orbitPose", () => {
  it("puts a view on the line from the rail centre through the point it faces", () => {
    const { position } = orbitPose(
      railAzimuth(SEAT_3_BOX),
      START_DISTANCE.large,
    );

    expect(
      Math.atan2(
        position.x - TABLE.railCentre.x,
        position.z - TABLE.railCentre.z,
      ),
    ).toBeCloseTo(railAzimuth(SEAT_3_BOX));
  });

  it("starts inside the polar limits", () => {
    const { position, target } = orbitPose(
      DEFAULT_AZIMUTH,
      START_DISTANCE.large,
    );
    const { phi } = new Spherical().setFromVector3(position.sub(target));

    expect(MathUtils.clamp(phi, MIN_POLAR, MAX_POLAR)).toBeCloseTo(phi);
  });

  it.each(START_DISTANCES)(
    "starts inside the distance limits at %d",
    (startDistance) => {
      const { position, target } = orbitPose(DEFAULT_AZIMUTH, startDistance);
      const distance = position.distanceTo(target);

      expect(MathUtils.clamp(distance, MIN_DISTANCE, MAX_DISTANCE)).toBeCloseTo(
        distance,
      );
    },
  );

  it.each(START_DISTANCES)(
    "lets the wheel go two notches in from %d",
    (startDistance) => {
      const distance = startDistance * WHEEL_NOTCH_SCALE ** WHEEL_NOTCHES_IN;

      expect(distance).toBeGreaterThanOrEqual(MIN_DISTANCE);
    },
  );
});

describe("cameraPosition", () => {
  it("lies the focal offset from the orbit pose", () => {
    const { position } = orbitPose(DEFAULT_AZIMUTH, START_DISTANCE.large);

    expect(
      cameraPosition(
        START_DISTANCE.large,
        START_POLAR,
        DEFAULT_AZIMUTH,
      ).distanceTo(position),
    ).toBeCloseTo(FOCAL_OFFSET_Y);
  });

  it("stands below the orbit pose", () => {
    const { position } = orbitPose(DEFAULT_AZIMUTH, START_DISTANCE.large);

    expect(
      cameraPosition(START_DISTANCE.large, START_POLAR, DEFAULT_AZIMUTH).y,
    ).toBeLessThan(position.y);
  });

  it.each(
    [MIN_DISTANCE, MAX_DISTANCE].flatMap((distance) =>
      [MIN_POLAR, MAX_POLAR].map((polar) => ({
        distance,
        polar,
        degrees: Math.round(MathUtils.radToDeg(polar)),
      })),
    ),
  )(
    "keeps the camera above the rail at distance $distance, polar $degrees degrees",
    ({ distance, polar }) => {
      const { y } = cameraPosition(distance, polar, DEFAULT_AZIMUTH);

      expect(y).toBeGreaterThan(TABLE.railTopY + RAIL_CLEARANCE);
    },
  );
});

describe("homeMove", () => {
  const SEAT_AZIMUTH = 0.5;
  const OTHER_SEAT_AZIMUTH = -0.5;

  it("lands the first known azimuth at once", () => {
    expect(homeMove(undefined, SEAT_AZIMUTH, false)).toEqual({
      transition: false,
    });
  });

  it("swings to a changed azimuth", () => {
    expect(homeMove(SEAT_AZIMUTH, OTHER_SEAT_AZIMUTH, false)).toEqual({
      transition: true,
    });
  });

  it("lands a changed azimuth at once under reduced motion", () => {
    expect(homeMove(SEAT_AZIMUTH, OTHER_SEAT_AZIMUTH, true)).toEqual({
      transition: false,
    });
  });

  it("leaves the camera for an unchanged azimuth", () => {
    expect(homeMove(SEAT_AZIMUTH, SEAT_AZIMUTH, false)).toBeNull();
  });

  it("leaves the camera while the azimuth isn't known", () => {
    expect(homeMove(SEAT_AZIMUTH, undefined, false)).toBeNull();
  });
});
