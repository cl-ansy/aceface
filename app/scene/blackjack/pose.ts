/**
 * Where a card or chip rests or passes through, in flat numbers a track can
 * interpolate. Roll turns the card about its long axis: 0 lies face up and
 * FACE_DOWN_ROLL face down. Pitch tips the piece, once turned, about the
 * table's x axis, as a chip on a sloping trough floor leans.
 */
export type Pose = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly roll: number;
  readonly pitch: number;
};

/** A small, fixed offset per piece so a hand or a stack doesn't look machine-placed. */
export type Jitter = {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
};

/** The most a piece's jitter moves it either way along x and z. */
export const JITTER_OFFSET = 0.02;
/** The most a piece's jitter turns it either way. */
export const JITTER_YAW = 0.04;

/** No offset: a piece exactly at its pose. */
export const NO_JITTER: Jitter = { x: 0, z: 0, yaw: 0 };

export const FACE_UP_ROLL = 0;
/** Untipped: every piece but a chip in a sloping trough. */
export const LEVEL_PITCH = 0;
export const FACE_DOWN_ROLL = Math.PI;

/** Whether a card lies with its back up, tilted or not. */
export function isFaceDown(pose: Pose): boolean {
  return Math.cos(pose.roll) < 0;
}
