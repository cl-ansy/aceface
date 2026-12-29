import { ROULETTE_TABLE } from "@/lib/rouletteTable";
import type { AssetPath } from "@/scene/common/loaders/loadingProgress";
import ModelMesh from "@/scene/common/meshes/ModelMesh";
import {
  ROULETTE_BALL_MESH,
  ROULETTE_BOWL_MESH,
  ROULETTE_TABLE_MESHES,
  ROULETTE_WHEEL_MESH,
} from "@/scene/common/meshes/gltf/rouletteModel";
import {
  meshNode,
  useModelNodes,
} from "@/scene/common/meshes/gltf/useModelNodes";

const { wheel, ball } = ROULETTE_TABLE;
const REST = ball.path.at(-1) ?? { radius: 0, y: 0 };
/** In the first pocket, where the baked tables have it. */
const BALL_POSITION = [
  wheel.x + Math.sin(wheel.firstPocketAngle) * REST.radius,
  REST.y,
  wheel.z + Math.cos(wheel.firstPocketAngle) * REST.radius,
] as const;

/** The roulette table from a file with the full table's nodes, its wheel unturned and its ball at rest. */
export function RouletteModel({ path }: { readonly path: AssetPath }) {
  const nodes = useModelNodes(path);
  return (
    <>
      {[...ROULETTE_TABLE_MESHES, ROULETTE_BOWL_MESH].map((name) => (
        <ModelMesh key={name} mesh={meshNode(path, nodes, name)} />
      ))}
      <group position={[wheel.x, wheel.y, wheel.z]}>
        <ModelMesh mesh={meshNode(path, nodes, ROULETTE_WHEEL_MESH)} />
      </group>
      <group position={BALL_POSITION}>
        <ModelMesh mesh={meshNode(path, nodes, ROULETTE_BALL_MESH)} />
      </group>
    </>
  );
}
