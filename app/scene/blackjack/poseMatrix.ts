import { Euler, Matrix4, Quaternion, Vector3 } from "three";

import type { Pose } from "@/scene/blackjack/pose";
import type { Jitter } from "@/scene/blackjack/timeline/timeline";

const UNIT_SCALE = new Vector3(1, 1, 1);
const position = new Vector3();
const rotation = new Euler();
const quaternion = new Quaternion();

/** No offset: a piece exactly at its pose. */
export const NO_JITTER: Jitter = { x: 0, z: 0, yaw: 0 };

/** A matrix that draws nothing, for a slot with no card in it. */
export const HIDDEN_MATRIX: Readonly<Matrix4> = new Matrix4().makeScale(
  0,
  0,
  0,
);

/** Composes a card's pose and jitter into `target`, which it returns. */
export function poseMatrix(
  pose: Pose,
  jitter: Jitter,
  target: Matrix4 = new Matrix4(),
): Matrix4 {
  position.set(pose.x + jitter.x, pose.y, pose.z + jitter.z);
  rotation.set(0, pose.yaw + jitter.yaw, pose.roll);
  quaternion.setFromEuler(rotation);
  return target.compose(position, quaternion, UNIT_SCALE);
}
