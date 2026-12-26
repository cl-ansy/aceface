import { ROULETTE_FELT_MESH } from "@/scene/common/meshes/gltf/rouletteModel";
import ModelMesh from "@/scene/common/meshes/ModelMesh";
import RouletteFelt from "@/scene/roulette/pieces/RouletteFelt";
import { useRouletteModel } from "@/scene/roulette/pieces/useRouletteModel";

export default function RouletteMesh() {
  const { still } = useRouletteModel();

  return still.map((mesh) =>
    mesh.name === ROULETTE_FELT_MESH ? (
      <RouletteFelt key={mesh.name} mesh={mesh} />
    ) : (
      <ModelMesh key={mesh.name} mesh={mesh} />
    ),
  );
}
