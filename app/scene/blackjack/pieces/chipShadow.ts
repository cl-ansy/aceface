import type { Matrix4 } from "three";

import { TABLE } from "@/lib/table";
import { CHIP_REST_Y } from "@/scene/blackjack/pieces/layout";
import { LEVEL_PITCH } from "@/scene/blackjack/pieces/pose";
import type { Jitter, Pose } from "@/scene/blackjack/pieces/pose";
import { poseMatrix } from "@/scene/blackjack/pieces/poseMatrix";
import { CHIP_THICKNESS } from "@/scene/common/meshes/chipModel";
import { FELT_SHADOW_LIFT } from "@/scene/common/meshes/feltShadow";

/** A chip tipped this far, in radians, has no shadow left on the felt. */
const SHADOW_FADE_PITCH = 0.2;

/**
 * How dark a chip's shadow on the felt is: in full while the chip rests on
 * the felt, gone once it's a chip's thickness up, so only a stack's bottom
 * chip has one. It fades as the chip tips too, on its way to or from the
 * rack, where a chip stands on edge under the felt and has none.
 */
export function chipShadowStrength(pose: Pose): number {
  if (pose.y < TABLE.feltY) {
    return 0;
  }
  const rise = Math.max(pose.y - CHIP_REST_Y, 0);
  const nearness = Math.max(1 - rise / CHIP_THICKNESS, 0);
  const tip = Math.abs(pose.pitch - LEVEL_PITCH);
  return nearness * Math.max(1 - tip / SHADOW_FADE_PITCH, 0);
}

/** Lays a chip's shadow flat on the felt under it, turned as it is. */
export function chipShadowMatrix(
  pose: Pose,
  jitter: Jitter,
  nodeMatrix: Matrix4,
  target: Matrix4,
): Matrix4 {
  return poseMatrix(
    { ...pose, y: TABLE.feltY + FELT_SHADOW_LIFT, pitch: LEVEL_PITCH },
    jitter,
    target,
  ).multiply(nodeMatrix);
}
