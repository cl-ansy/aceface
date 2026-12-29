import type { Object3D } from "three";
import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";

import type { Placement } from "@/lib/table";
import type { OrbitPose } from "@/scene/common/cameras/orbit";

/** Where the camera is and which way it's turned. */
export type Stand = {
  readonly position: Vector3;
  readonly turn: Quaternion;
};

export type Glide = {
  readonly from: Stand;
  readonly to: Stand;
  /** Whether it's on its way out to the lobby, which is a way in played backwards. */
  readonly isOut: boolean;
};

const WORLD_UP = new Vector3(0, 1, 0);

export function standAt({ position, target }: OrbitPose): Stand {
  return {
    position,
    turn: new Quaternion().setFromRotationMatrix(
      new Matrix4().lookAt(position, target, WORLD_UP),
    ),
  };
}

export const GLIDE_MS = 1200;
/**
 * On the way in the camera comes down first and turns last, so it passes under
 * no lamp and keeps the table in view.
 */
const HEIGHT_DONE_AT = 0.6;
const TURN_STARTS_AT = 0.4;

/** Moves the camera to a share of the way, from 0 to 1. */
export function moveOnGlide(
  camera: Object3D,
  { from, to, isOut }: Glide,
  share: number,
): void {
  const [far, near] = isOut ? [to, from] : [from, to];
  const inward = isOut ? 1 - share : share;
  camera.position.lerpVectors(
    far.position,
    near.position,
    MathUtils.smoothstep(inward, 0, 1),
  );
  camera.position.y = MathUtils.lerp(
    far.position.y,
    near.position.y,
    MathUtils.smoothstep(inward, 0, HEIGHT_DONE_AT),
  );
  camera.quaternion.slerpQuaternions(
    far.turn,
    near.turn,
    MathUtils.smoothstep(inward, TURN_STARTS_AT, 1),
  );
}

function placeMatrix({ x, z, rotationY }: Placement): Matrix4 {
  return new Matrix4().makeRotationY(rotationY).setPosition(x, 0, z);
}

/** Keeps the camera where it is in the lobby as the lobby moves from having one place at the origin to having another there. */
export function changeAxes(
  camera: Object3D,
  from: Placement,
  to: Placement,
): void {
  camera.applyMatrix4(placeMatrix(to).invert().multiply(placeMatrix(from)));
}
