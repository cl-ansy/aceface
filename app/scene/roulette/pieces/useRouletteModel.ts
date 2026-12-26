import type { Mesh } from "three";

import {
  ROULETTE_BALL_MESH,
  ROULETTE_BOWL_MESH,
  ROULETTE_MODEL_PATH,
  ROULETTE_TABLE_MESHES,
  ROULETTE_WHEEL_MESH,
} from "@/scene/common/meshes/gltf/rouletteModel";
import {
  meshNode,
  useModelNodes,
} from "@/scene/common/meshes/gltf/useModelNodes";

export function useRouletteModel(): {
  /** The table's material zones and the bowl, which stand still. */
  still: ReadonlyArray<Mesh>;
  wheel: Mesh;
  ball: Mesh;
} {
  const nodes = useModelNodes(ROULETTE_MODEL_PATH);
  const mesh = (name: string) => meshNode(ROULETTE_MODEL_PATH, nodes, name);
  return {
    still: [...ROULETTE_TABLE_MESHES, ROULETTE_BOWL_MESH].map(mesh),
    wheel: mesh(ROULETTE_WHEEL_MESH),
    ball: mesh(ROULETTE_BALL_MESH),
  };
}
