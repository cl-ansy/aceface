import type { Mesh } from "three";

import {
  CHIP_MESH,
  CHIP_SHADOW_MESH,
  CHIPS_MODEL_PATH,
  FLOAT_CHIP_MESH,
} from "@/scene/common/meshes/gltf/chipsModel";
import {
  meshNode,
  useModelNodes,
} from "@/scene/common/meshes/gltf/useModelNodes";

export function useChipsModel(): {
  /** Every value's chip, its base colour left to chips.ktx2. */
  chip: Mesh;
  /** The chip's rim alone, sharing its material. */
  floatChip: Mesh;
  /** The plane a resting chip's shadow is drawn on. */
  chipShadow: Mesh;
} {
  const nodes = useModelNodes(CHIPS_MODEL_PATH);
  return {
    chip: meshNode(CHIPS_MODEL_PATH, nodes, CHIP_MESH),
    floatChip: meshNode(CHIPS_MODEL_PATH, nodes, FLOAT_CHIP_MESH),
    chipShadow: meshNode(CHIPS_MODEL_PATH, nodes, CHIP_SHADOW_MESH),
  };
}
