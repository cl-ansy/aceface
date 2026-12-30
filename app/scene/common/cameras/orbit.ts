import { MathUtils, Spherical, Vector3 } from "three";

import { TABLE } from "@/lib/table";
import type { TablePoint } from "@/lib/table";

/**
 * The rail centre at felt height. The rail, the stools and the boxes all
 * curve round it, so orbiting it carries the camera along the rail, facing
 * the dealer.
 */
export const ORBIT_TARGET = {
  x: TABLE.railCentre.x,
  y: TABLE.feltY,
  z: TABLE.railCentre.z,
} as const;

/**
 * How far a seat's view starts, picked by eye. A small screen starts farther
 * back, since the UI over the canvas covers more of it.
 */
export const START_DISTANCE = { small: 13.5, large: 12 } as const;
export const START_POLAR = MathUtils.degToRad(39);

/**
 * Moves the camera down its own up axis, which also takes it back from the
 * target, without turning it: from the start view, about 2.5 down and 3.1
 * back. The table rides higher on screen, clear of the bottom bar, while the
 * orbit stays round the rail centre.
 */
export const FOCAL_OFFSET_Y = 4;

export const MIN_POLAR = MathUtils.degToRad(20);
/**
 * The focal offset lowers the camera by FOCAL_OFFSET_Y * sin(polar), so at
 * MIN_DISTANCE a lower limit takes the camera down to the rail: at 62 degrees
 * it ends under 0.3 above the rail's top. 60 keeps it about 0.6 above it.
 */
export const MAX_POLAR = MathUtils.degToRad(60);
/** Two wheel notches in from the large start view. */
export const MIN_DISTANCE = 8.5;
export const MAX_DISTANCE = 50;

/** The centre seat's view, which a spectator gets. */
export const DEFAULT_AZIMUTH = 0;

/** The angle of a point round the rail centre, as camera-controls measures azimuth. */
export function railAzimuth(point: TablePoint): number {
  return Math.atan2(point.x - TABLE.railCentre.x, point.z - TABLE.railCentre.z);
}

export const AZIMUTH_MARGIN = MathUtils.degToRad(10);

/** How far either way the camera swings: just past the outer seats, short of the dealer's side. */
export const AZIMUTH_LIMIT =
  Math.max(
    ...TABLE.cupHolders.map((cupHolder) => Math.abs(railAzimuth(cupHolder))),
  ) + AZIMUTH_MARGIN;

export type OrbitPose = {
  readonly position: Vector3;
  readonly target: Vector3;
};

function orbitTarget(): Vector3 {
  return new Vector3(ORBIT_TARGET.x, ORBIT_TARGET.y, ORBIT_TARGET.z);
}

function posePosition(distance: number, polar: number, azimuth: number) {
  return new Vector3()
    .setFromSpherical(new Spherical(distance, polar, azimuth))
    .add(orbitTarget());
}

/** The start view from `azimuth`, `distance` back, for setLookAt. */
export function orbitPose(azimuth: number, distance: number): OrbitPose {
  return {
    position: posePosition(distance, START_POLAR, azimuth),
    target: orbitTarget(),
  };
}

const WORLD_UP = new Vector3(0, 1, 0);

/**
 * Where the camera stands for an orbit pose. camera-controls clamps the
 * pose, turns the camera to the target, then moves it along its own up axis
 * by the focal offset with y flipped, keeping the pose's orientation.
 */
export function cameraPosition(
  distance: number,
  polar: number,
  azimuth: number,
): Vector3 {
  const position = posePosition(distance, polar, azimuth);
  const forward = orbitTarget().sub(position).normalize();
  const up = forward.clone().cross(WORLD_UP).cross(forward).normalize();
  return position.addScaledVector(up, -FOCAL_OFFSET_Y);
}

/** A view the camera goes to when it's given one it hasn't had, the same azimuth or not. */
export type CameraHome = { readonly azimuth: number };

/** Where a camera that glided from the lobby stands. */
export const DEFAULT_HOME: CameraHome = { azimuth: DEFAULT_AZIMUTH };

export type HomeMove = { readonly transition: boolean };

/**
 * How the camera gets to a new home, or null to leave it where the player
 * dragged it. An undefined home isn't known yet, so the first one that is
 * lands at once rather than swinging in from the default view.
 */
export function homeMove(
  previous: CameraHome | undefined,
  next: CameraHome | undefined,
  reducedMotion: boolean,
): HomeMove | null {
  if (next === undefined || next === previous) {
    return null;
  }
  return { transition: previous !== undefined && !reducedMotion };
}
