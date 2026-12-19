import { MathUtils, Spherical } from "three";
import { describe, expect, it } from "vitest";

import { CUP_HOLDERS, RAIL_CENTRE, stoolPlacement } from "@/lib/table";
import {
  AZIMUTH_LIMIT,
  homeMove,
  MAX_DISTANCE,
  MAX_POLAR,
  MIN_DISTANCE,
  MIN_POLAR,
  orbitPose,
  seatAzimuth,
} from "@/scene/common/cameras/orbit";

const CENTRE_CUP_HOLDER = { x: 0, z: 4.84 };
const SEAT_3_CUP_HOLDER = { x: 4.58, z: 3.73 };
// The rail's front edge is a circle of this radius round the rail centre,
// and it ends where it meets the dealer's edge of the table.
const RAIL_FRONT_RADIUS = 10.82;
const DEALER_EDGE_Z = -6.296;

function railEndAzimuth(): number {
  const dz = DEALER_EDGE_Z - RAIL_CENTRE.z;
  return Math.atan2(Math.sqrt(RAIL_FRONT_RADIUS ** 2 - dz ** 2), dz);
}

describe("seatAzimuth", () => {
  it("puts the centre seat at azimuth 0", () => {
    expect(seatAzimuth(CENTRE_CUP_HOLDER)).toBeCloseTo(0);
  });
});

describe("AZIMUTH_LIMIT", () => {
  it.each(CUP_HOLDERS)("reaches the seat at %o", (cupHolder) => {
    expect(Math.abs(seatAzimuth(cupHolder))).toBeLessThan(AZIMUTH_LIMIT);
  });

  it("stops short of the rail's ends", () => {
    expect(AZIMUTH_LIMIT).toBeLessThan(railEndAzimuth());
  });
});

describe("orbitPose", () => {
  it("puts a seat's view on the line from the rail centre through its cup holder", () => {
    const { position } = orbitPose(seatAzimuth(SEAT_3_CUP_HOLDER));

    expect(
      Math.atan2(position.x - RAIL_CENTRE.x, position.z - RAIL_CENTRE.z),
    ).toBeCloseTo(seatAzimuth(SEAT_3_CUP_HOLDER));
  });

  it("puts a seat's view behind its stool", () => {
    const { position } = orbitPose(seatAzimuth(SEAT_3_CUP_HOLDER));
    const stool = stoolPlacement(SEAT_3_CUP_HOLDER);

    expect(
      Math.hypot(position.x - RAIL_CENTRE.x, position.z - RAIL_CENTRE.z),
    ).toBeGreaterThan(
      Math.hypot(stool.x - RAIL_CENTRE.x, stool.z - RAIL_CENTRE.z),
    );
  });

  it.each(CUP_HOLDERS)(
    "keeps the view from the seat at %o inside the polar limits",
    (cupHolder) => {
      const { position, target } = orbitPose(seatAzimuth(cupHolder));
      const { phi } = new Spherical().setFromVector3(position.sub(target));

      expect(MathUtils.clamp(phi, MIN_POLAR, MAX_POLAR)).toBeCloseTo(phi);
    },
  );

  it.each(CUP_HOLDERS)(
    "keeps the view from the seat at %o inside the distance limits",
    (cupHolder) => {
      const { position, target } = orbitPose(seatAzimuth(cupHolder));
      const distance = position.distanceTo(target);

      expect(MathUtils.clamp(distance, MIN_DISTANCE, MAX_DISTANCE)).toBeCloseTo(
        distance,
      );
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
