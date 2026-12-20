import { MathUtils, Spherical } from "three";
import { describe, expect, it } from "vitest";

import { CUP_HOLDERS, RAIL_CENTRE, RAIL_TOP_Y } from "@/lib/table";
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

const CENTRE_CUP_HOLDER = { x: 0, z: 4.84 };
const SEAT_3_BOX = { x: 1.89, z: 0.75 };
// The rail's front edge is a circle of this radius round the rail centre,
// and it ends where it meets the dealer's edge of the table.
const RAIL_FRONT_RADIUS = 10.82;
const DEALER_EDGE_Z = -6.296;
// TableCamera's near plane, so the rail can't cut into the view.
const RAIL_CLEARANCE = 0.5;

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
  it.each(CUP_HOLDERS)("reaches the cup holder at %o", (cupHolder) => {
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

  it("starts inside the polar limits", () => {
    const { position, target } = orbitPose(DEFAULT_AZIMUTH);
    const { phi } = new Spherical().setFromVector3(position.sub(target));

    expect(MathUtils.clamp(phi, MIN_POLAR, MAX_POLAR)).toBeCloseTo(phi);
  });

  it("starts inside the distance limits", () => {
    const { position, target } = orbitPose(DEFAULT_AZIMUTH);
    const distance = position.distanceTo(target);

    expect(MathUtils.clamp(distance, MIN_DISTANCE, MAX_DISTANCE)).toBeCloseTo(
      distance,
    );
  });
});

describe("cameraPosition", () => {
  it("lies the focal offset from the orbit pose", () => {
    const { position } = orbitPose(DEFAULT_AZIMUTH);

    expect(
      cameraPosition(START_DISTANCE, START_POLAR, DEFAULT_AZIMUTH).distanceTo(
        position,
      ),
    ).toBeCloseTo(FOCAL_OFFSET_Y);
  });

  it("stands below the orbit pose", () => {
    const { position } = orbitPose(DEFAULT_AZIMUTH);

    expect(
      cameraPosition(START_DISTANCE, START_POLAR, DEFAULT_AZIMUTH).y,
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

      expect(y).toBeGreaterThan(RAIL_TOP_Y + RAIL_CLEARANCE);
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
