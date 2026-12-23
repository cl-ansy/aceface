import { TABLE } from "@/lib/table";
import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";

/** The red plastic lens in the felt that the dealer reads the hole card's corner in, and its frame. */
export default function Peeker() {
  const { peeker } = useTableModel();
  const { x, z } = TABLE.peeker;

  return (
    <group position={[x, TABLE.feltY, z]}>
      <group
        position={peeker.node.position}
        quaternion={peeker.node.quaternion}
        scale={peeker.node.scale}
      >
        {peeker.meshes.map((mesh) => (
          <mesh
            key={mesh.name}
            geometry={mesh.geometry}
            material={mesh.material}
            receiveShadow
          />
        ))}
      </group>
    </group>
  );
}
