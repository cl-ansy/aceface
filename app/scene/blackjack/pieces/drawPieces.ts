import { Matrix4 } from "three";

import { TABLE } from "@/lib/table";
import { cardBow } from "@/scene/blackjack/pieces/cardBow";
import {
  cardShadowMatrix,
  cardShadowStrength,
} from "@/scene/blackjack/pieces/cardShadow";
import { CHIP_REST_Y } from "@/scene/blackjack/pieces/layout";
import type { CardInstances } from "@/scene/common/meshes/cardLayer";
import { setCardBow } from "@/scene/common/meshes/cardLayer";
import type { ChipLayerInstances } from "@/scene/common/meshes/chipLayer";
import {
  chipShadowMatrix,
  chipShadowStrength,
} from "@/scene/common/meshes/chipShadow";
import type { FeltShadows } from "@/scene/common/meshes/feltShadow";
import { HIDDEN_MATRIX, poseMatrix } from "@/scene/common/meshes/poseMatrix";
import type { InstanceFrame } from "@/scene/common/timeline/instancePool";

const matrix = new Matrix4();

function drawShadow(
  { mesh, strengths, nodeMatrix }: FeltShadows,
  frame: InstanceFrame,
  strengthOf: typeof cardShadowStrength,
  matrixOf: typeof cardShadowMatrix,
) {
  const strength = frame.visible ? strengthOf(frame.pose) : 0;
  mesh.setMatrixAt(
    frame.slot,
    strength > 0
      ? matrixOf(frame.pose, frame.jitter, nodeMatrix, matrix)
      : HIDDEN_MATRIX,
  );
  strengths.setX(frame.slot, strength);
  mesh.instanceMatrix.needsUpdate = true;
  strengths.needsUpdate = true;
}

/** Writes a card's frame to its slot, and its shadow's. */
export function drawCard(
  { mesh, layers, shadows }: CardInstances,
  frame: InstanceFrame,
) {
  mesh.setMatrixAt(
    frame.slot,
    frame.visible
      ? poseMatrix(frame.pose, frame.jitter, matrix)
      : HIDDEN_MATRIX,
  );
  layers.setX(frame.slot, frame.layer);
  setCardBow(mesh, frame.slot, cardBow(frame.pose));
  mesh.instanceMatrix.needsUpdate = true;
  layers.needsUpdate = true;

  drawShadow(shadows, frame, cardShadowStrength, cardShadowMatrix);
}

const feltChipShadowStrength: typeof cardShadowStrength = (pose) =>
  chipShadowStrength(pose, TABLE.feltY, CHIP_REST_Y);

const feltChipShadowMatrix: typeof cardShadowMatrix = (
  pose,
  jitter,
  nodeMatrix,
  target,
) => chipShadowMatrix(pose, jitter, TABLE.feltY, nodeMatrix, target);

/** Writes a chip's frame to its slot, and its shadow's. */
export function drawChip(
  { chips: { mesh, layers, nodeMatrix }, shadows }: ChipLayerInstances,
  frame: InstanceFrame,
) {
  mesh.setMatrixAt(
    frame.slot,
    frame.visible
      ? poseMatrix(frame.pose, frame.jitter, matrix).multiply(nodeMatrix)
      : HIDDEN_MATRIX,
  );
  layers.setX(frame.slot, frame.layer);
  mesh.instanceMatrix.needsUpdate = true;
  layers.needsUpdate = true;
  drawShadow(shadows, frame, feltChipShadowStrength, feltChipShadowMatrix);
}
