import ModelMesh from "@/scene/common/meshes/ModelMesh";
import { useRouletteModel } from "@/scene/roulette/pieces/useRouletteModel";

export default function RouletteMesh() {
  const { still } = useRouletteModel();

  return still.map((mesh) => <ModelMesh key={mesh.name} mesh={mesh} />);
}
