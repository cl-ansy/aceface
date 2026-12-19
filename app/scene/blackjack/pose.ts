/**
 * Where a card or chip rests or passes through, in flat numbers a track can
 * interpolate. Roll turns the card about its long axis: 0 lies face up and
 * FACE_DOWN_ROLL face down.
 */
export type Pose = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly roll: number;
};

export const FACE_UP_ROLL = 0;
export const FACE_DOWN_ROLL = Math.PI;
