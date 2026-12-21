import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";

export default function TableMesh() {
  const { table } = useTableModel();

  return table.map((mesh) => (
    <mesh
      key={mesh.name}
      geometry={mesh.geometry}
      material={mesh.material}
      position={mesh.position}
      quaternion={mesh.quaternion}
      scale={mesh.scale}
      castShadow
      receiveShadow
    />
  ));
}
