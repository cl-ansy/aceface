import { ROULETTE_TABLE } from "@/lib/rouletteTable";
import ModelMesh from "@/scene/common/meshes/ModelMesh";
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

const { wheel, ball } = ROULETTE_TABLE;
const REST = ball.path.at(-1) ?? { radius: 0, y: 0 };
/** In the first pocket, where the low table has it. */
const BALL_POSITION = [
  wheel.x + Math.sin(wheel.firstPocketAngle) * REST.radius,
  REST.y,
  wheel.z + Math.cos(wheel.firstPocketAngle) * REST.radius,
] as const;

/** The full roulette table, its wheel unturned and its ball at rest. */
export function RouletteModel() {
  const nodes = useModelNodes(ROULETTE_MODEL_PATH);
  return (
    <>
      {[...ROULETTE_TABLE_MESHES, ROULETTE_BOWL_MESH].map((name) => (
        <ModelMesh
          key={name}
          mesh={meshNode(ROULETTE_MODEL_PATH, nodes, name)}
        />
      ))}
      <group position={[wheel.x, wheel.y, wheel.z]}>
        <ModelMesh
          mesh={meshNode(ROULETTE_MODEL_PATH, nodes, ROULETTE_WHEEL_MESH)}
        />
      </group>
      <group position={BALL_POSITION}>
        <ModelMesh
          mesh={meshNode(ROULETTE_MODEL_PATH, nodes, ROULETTE_BALL_MESH)}
        />
      </group>
    </>
  );
}
