import type { CompressedArrayTexture, Mesh } from "three";
import { DynamicDrawUsage } from "three";

import type { ChipInstances } from "@/scene/common/meshes/chipInstances";
import {
  createChipInstances,
  disposeChipInstances,
} from "@/scene/common/meshes/chipInstances";
import type { FeltShadows } from "@/scene/common/meshes/feltShadow";
import {
  createFeltShadows,
  disposeFeltShadows,
} from "@/scene/common/meshes/feltShadow";

/** The table's chips and the shadows their stacks throw on the felt. */
export type ChipLayerInstances = {
  readonly chips: ChipInstances;
  readonly shadows: FeltShadows;
};

/** Chips that move, and their shadows, as two instanced meshes. */
export function createChipLayer(
  chip: Mesh,
  chipShadow: Mesh,
  texture: CompressedArrayTexture,
  capacity: number,
  isGlowing = true,
): ChipLayerInstances {
  const chips = createChipInstances(chip, texture, capacity, isGlowing);
  chips.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  chips.layers.setUsage(DynamicDrawUsage);
  chips.mesh.count = 0;
  // As with the cards: the bounds three computes once would be wrong as
  // soon as a chip moves.
  chips.mesh.frustumCulled = false;
  chips.mesh.castShadow = true;
  return { chips, shadows: createFeltShadows(chipShadow, capacity) };
}

export function disposeChipLayer({ chips, shadows }: ChipLayerInstances): void {
  disposeChipInstances(chips);
  disposeFeltShadows(shadows);
}
