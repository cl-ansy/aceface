import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";

export default function TableMesh() {
  const { table } = useTableModel();

  return (
    <mesh
      geometry={table.geometry}
      material={table.material}
      position={table.position}
      quaternion={table.quaternion}
      scale={table.scale}
      castShadow
      receiveShadow
    />
  );
}
