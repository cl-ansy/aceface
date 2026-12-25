import type { CompressedArrayTexture, Mesh } from "three";
import { Matrix4 } from "three";

import type { ChipInstances } from "@/scene/blackjack/pieces/chipInstances";
import { createChipInstances } from "@/scene/blackjack/pieces/chipInstances";
import { NO_JITTER } from "@/scene/blackjack/pieces/pose";
import { poseMatrix } from "@/scene/blackjack/pieces/poseMatrix";
import type { FloatChip } from "@/scene/blackjack/pieces/rack";
import { chipLayerIndex } from "@/scene/common/meshes/chipModel";

const matrix = new Matrix4();

/** The float's run ends, drawn whole, and its inner chips, drawn as rims. */
export type FloatInstances = {
  readonly ends: ChipInstances;
  readonly inner: ChipInstances;
};

function fill(
  model: Mesh,
  texture: CompressedArrayTexture,
  float: ReadonlyArray<FloatChip>,
): ChipInstances {
  const instances = createChipInstances(model, texture, float.length);
  float.forEach(({ denomination, pose }, index) => {
    instances.mesh.setMatrixAt(
      index,
      poseMatrix(pose, NO_JITTER, matrix).multiply(instances.nodeMatrix),
    );
    instances.layers.setX(index, chipLayerIndex(denomination));
  });
  instances.mesh.computeBoundingSphere();
  return instances;
}

/**
 * The rack's float as two instanced meshes. Its chips stand face to face,
 * so only a run's first and last show a face, and the rest draw `floatChip`.
 */
export function createFloatInstances(
  float: ReadonlyArray<FloatChip>,
  models: { readonly chip: Mesh; readonly floatChip: Mesh },
  texture: CompressedArrayTexture,
): FloatInstances {
  return {
    ends: fill(
      models.chip,
      texture,
      float.filter(({ runEnd }) => runEnd),
    ),
    inner: fill(
      models.floatChip,
      texture,
      float.filter(({ runEnd }) => !runEnd),
    ),
  };
}
