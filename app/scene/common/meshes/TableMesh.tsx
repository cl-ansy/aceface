import type { Mesh } from "three";

import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";
import ModelMesh from "@/scene/common/meshes/ModelMesh";
import OutlineMesh from "@/scene/dev/looks/OutlineMesh";
import { useLookMaterial, useLookOutline } from "@/scene/dev/looks/useLook";

function TableZone({ mesh }: { readonly mesh: Mesh }) {
  const material = useLookMaterial(mesh);
  const outline = useLookOutline(mesh);

  return (
    <>
      <ModelMesh mesh={mesh} material={material} />
      {outline && <OutlineMesh outline={outline} />}
    </>
  );
}

export default function TableMesh() {
  const { table } = useTableModel();

  return table.map((mesh) => <TableZone key={mesh.name} mesh={mesh} />);
}
