import { MathUtils, Spherical, Vector3 } from "three";

import { TABLE_HEIGHT } from "@/lib/constants";
import { CUP_HOLDERS, RAIL_CENTRE } from "@/lib/table";
import type { TablePoint } from "@/lib/table";

/**
 * The rail centre at felt height. The rail, the stools and the boxes all
 * curve round it, so orbiting it carries the camera along the rail, facing
 * the dealer.
 */
export const ORBIT_TARGET = {
  x: RAIL_CENTRE.x,
  y: TABLE_HEIGHT,
  z: RAIL_CENTRE.z,
} as const;

/**
 * A seat's view, as close as the original overhead view: for the centre seat
 * it starts where that view did, at (0, 20, 4).
 */
export const START_DISTANCE = 13.5;
export const START_POLAR = MathUtils.degToRad(39);

/**
 * Raises the camera in its own frame, so the table rides higher on screen,
 * clear of the bottom bar, while the camera still orbits the rail centre.
 */
export const FOCAL_OFFSET_Y = 4;

export const MIN_POLAR = MathUtils.degToRad(20);
export const MAX_POLAR = MathUtils.degToRad(70);
export const MIN_DISTANCE = 10;
export const MAX_DISTANCE = 50;

/** The centre seat's view, which a spectator gets. */
export const DEFAULT_AZIMUTH = 0;

/** The angle of a point round the rail centre, as camera-controls measures azimuth. */
export function railAzimuth(point: TablePoint): number {
  return Math.atan2(point.x - RAIL_CENTRE.x, point.z - RAIL_CENTRE.z);
}

export const AZIMUTH_MARGIN = MathUtils.degToRad(10);

/** How far either way the camera swings: just past the outer seats, short of the dealer's side. */
export const AZIMUTH_LIMIT =
  Math.max(
    ...CUP_HOLDERS.map((cupHolder) => Math.abs(railAzimuth(cupHolder))),
  ) + AZIMUTH_MARGIN;

export type OrbitPose = {
  readonly position: Vector3;
  readonly target: Vector3;
};

/** The start view from `azimuth`, for setLookAt. */
export function orbitPose(azimuth: number): OrbitPose {
  const target = new Vector3(ORBIT_TARGET.x, ORBIT_TARGET.y, ORBIT_TARGET.z);
  const offset = new Vector3().setFromSpherical(
    new Spherical(START_DISTANCE, START_POLAR, azimuth),
  );
  return { position: target.clone().add(offset), target };
}

const WORLD_UP = new Vector3(0, 1, 0);

/**
 * Where the camera stands in the start view from `azimuth`: the pose moved
 * along the camera's own up axis by the focal offset, which camera-controls
 * applies with y flipped.
 */
export function startCameraPosition(azimuth: number): Vector3 {
  const { position, target } = orbitPose(azimuth);
  const forward = target.clone().sub(position).normalize();
  const up = forward.clone().cross(WORLD_UP).cross(forward).normalize();
  return position.addScaledVector(up, -FOCAL_OFFSET_Y);
}

export type HomeMove = { readonly transition: boolean };

/**
 * How the camera gets to a new home azimuth, or null to leave it where the
 * player dragged it. An undefined azimuth isn't known yet, so the first one
 * that is lands at once rather than swinging in from the default view.
 */
export function homeMove(
  previousAzimuth: number | undefined,
  nextAzimuth: number | undefined,
  reducedMotion: boolean,
): HomeMove | null {
  if (nextAzimuth === undefined || nextAzimuth === previousAzimuth) {
    return null;
  }
  return { transition: previousAzimuth !== undefined && !reducedMotion };
}
