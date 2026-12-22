import type { Matrix4 } from "three";

import { TABLE } from "@/lib/table";
import { CHIP_THICKNESS } from "@/scene/blackjack/chips";
import { CHIP_REST_Y } from "@/scene/blackjack/layout";
import { LEVEL_PITCH } from "@/scene/blackjack/pose";
import type { Jitter, Pose } from "@/scene/blackjack/pose";
import { poseMatrix } from "@/scene/blackjack/poseMatrix";
import { FELT_SHADOW_LIFT } from "@/scene/common/meshes/feltShadow";

/**
 * How dark a chip's shadow on the felt is: in full while the chip rests on
 * the felt, gone once it's a chip's thickness up, so only a stack's bottom
 * chip has one. A chip in the rack, under the felt or on its edge, has none.
 */
export function chipShadowStrength(pose: Pose): number {
  if (pose.pitch !== LEVEL_PITCH || pose.y < TABLE.feltY) {
    return 0;
  }
  const rise = Math.max(pose.y - CHIP_REST_Y, 0);
  return Math.max(1 - rise / CHIP_THICKNESS, 0);
}

/** Lays a chip's shadow on the felt under it, turned as it is. */
export function chipShadowMatrix(
  pose: Pose,
  jitter: Jitter,
  nodeMatrix: Matrix4,
  target: Matrix4,
): Matrix4 {
  return poseMatrix(
    { ...pose, y: TABLE.feltY + FELT_SHADOW_LIFT },
    jitter,
    target,
  ).multiply(nodeMatrix);
}
