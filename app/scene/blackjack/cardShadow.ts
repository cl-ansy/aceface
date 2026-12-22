import type { Matrix4 } from "three";

import { TABLE } from "@/lib/table";
import { cardBow } from "@/scene/blackjack/cardBow";
import { CARD_REST_Y } from "@/scene/blackjack/layout";
import { FACE_UP_ROLL, LEVEL_PITCH } from "@/scene/blackjack/pose";
import type { Jitter, Pose } from "@/scene/blackjack/pose";
import { poseMatrix } from "@/scene/blackjack/poseMatrix";
import { CARD_WIDTH } from "@/scene/common/meshes/cards";

/**
 * A card's shadow lies this far over TABLE.feltY, under the bowed card's
 * lowest point. The felt itself stands 0.00052 over it, since the measure is
 * rounded.
 */
const SHADOW_LIFT = 0.0008;
/** A card whose lower long edge is this far over where a flat card rests has no shadow left on the felt. */
const SHADOW_FADE_RISE = 0.1;

/**
 * How dark a card's shadow on the felt is: in full while its lower long
 * edge rests on the felt, as a fanned card's free edge does, fading as that
 * edge rises SHADOW_FADE_RISE, and only for a card lying level enough to
 * bow, since the shadow is a level card's.
 */
export function cardShadowStrength(pose: Pose): number {
  const edgeRise =
    pose.y - CARD_REST_Y - (CARD_WIDTH / 2) * Math.abs(Math.sin(pose.roll));
  const nearness = Math.max(1 - Math.max(edgeRise, 0) / SHADOW_FADE_RISE, 0);
  return nearness * cardBow(pose);
}

/** Lays a card's shadow flat on the felt under it, turned as it is. */
export function cardShadowMatrix(
  pose: Pose,
  jitter: Jitter,
  nodeMatrix: Matrix4,
  target: Matrix4,
): Matrix4 {
  return poseMatrix(
    {
      ...pose,
      y: TABLE.feltY + SHADOW_LIFT,
      roll: FACE_UP_ROLL,
      pitch: LEVEL_PITCH,
    },
    jitter,
    target,
  ).multiply(nodeMatrix);
}
