import type { Mesh } from "three";

import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";
import ModelMesh from "@/scene/common/meshes/ModelMesh";
import { useLookMaterial } from "@/scene/dev/looks/useLook";

function TableZone({ mesh }: { readonly mesh: Mesh }) {
  return <ModelMesh mesh={mesh} material={useLookMaterial(mesh)} />;
}

export default function TableMesh() {
  const { table } = useTableModel();

  return table.map((mesh) => <TableZone key={mesh.name} mesh={mesh} />);
}
