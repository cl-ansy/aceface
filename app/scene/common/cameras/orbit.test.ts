import { MathUtils, Spherical } from "three";
import { describe, expect, it } from "vitest";

import { CUP_HOLDERS, RAIL_CENTRE } from "@/lib/table";
import {
  AZIMUTH_LIMIT,
  DEFAULT_AZIMUTH,
  FOCAL_OFFSET_Y,
  homeMove,
  MAX_DISTANCE,
  MAX_POLAR,
  MIN_DISTANCE,
  MIN_POLAR,
  orbitPose,
  railAzimuth,
  startCameraPosition,
} from "@/scene/common/cameras/orbit";

const CENTRE_CUP_HOLDER = { x: 0, z: 4.84 };
const SEAT_3_BOX = { x: 1.89, z: 0.75 };
// The rail's front edge is a circle of this radius round the rail centre,
// and it ends where it meets the dealer's edge of the table.
const RAIL_FRONT_RADIUS = 10.82;
const DEALER_EDGE_Z = -6.296;

function railEndAzimuth(): number {
  const dz = DEALER_EDGE_Z - RAIL_CENTRE.z;
  return Math.atan2(Math.sqrt(RAIL_FRONT_RADIUS ** 2 - dz ** 2), dz);
}

describe("railAzimuth", () => {
  it("puts the centre seat at azimuth 0", () => {
    expect(railAzimuth(CENTRE_CUP_HOLDER)).toBeCloseTo(0);
  });
});

describe("AZIMUTH_LIMIT", () => {
  it.each(CUP_HOLDERS)("reaches the seat at %o", (cupHolder) => {
    expect(Math.abs(railAzimuth(cupHolder))).toBeLessThan(AZIMUTH_LIMIT);
  });

  it("stops short of the rail's ends", () => {
    expect(AZIMUTH_LIMIT).toBeLessThan(railEndAzimuth());
  });
});

describe("orbitPose", () => {
  it("puts a view on the line from the rail centre through the point it faces", () => {
    const { position } = orbitPose(railAzimuth(SEAT_3_BOX));

    expect(
      Math.atan2(position.x - RAIL_CENTRE.x, position.z - RAIL_CENTRE.z),
    ).toBeCloseTo(railAzimuth(SEAT_3_BOX));
  });

  it.each(CUP_HOLDERS)(
    "keeps the view from the seat at %o inside the polar limits",
    (cupHolder) => {
      const { position, target } = orbitPose(railAzimuth(cupHolder));
      const { phi } = new Spherical().setFromVector3(position.sub(target));

      expect(MathUtils.clamp(phi, MIN_POLAR, MAX_POLAR)).toBeCloseTo(phi);
    },
  );

  it.each(CUP_HOLDERS)(
    "keeps the view from the seat at %o inside the distance limits",
    (cupHolder) => {
      const { position, target } = orbitPose(railAzimuth(cupHolder));
      const distance = position.distanceTo(target);

      expect(MathUtils.clamp(distance, MIN_DISTANCE, MAX_DISTANCE)).toBeCloseTo(
        distance,
      );
    },
  );
});

describe("startCameraPosition", () => {
  it("lies the focal offset from the pose", () => {
    const { position } = orbitPose(DEFAULT_AZIMUTH);

    expect(
      startCameraPosition(DEFAULT_AZIMUTH).distanceTo(position),
    ).toBeCloseTo(Math.abs(FOCAL_OFFSET_Y));
  });

  it("stands below the pose", () => {
    const { position } = orbitPose(DEFAULT_AZIMUTH);

    expect(startCameraPosition(DEFAULT_AZIMUTH).y).toBeLessThan(position.y);
  });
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
