import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";
import ModelMesh from "@/scene/common/meshes/ModelMesh";

export default function TableMesh() {
  const { table } = useTableModel();

  return table.map((mesh) => <ModelMesh key={mesh.name} mesh={mesh} />);
}
