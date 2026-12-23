import { TABLE } from "@/lib/table";
import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";

/** The block the dealer reads the hole card's corner over: its body and its glass, a mesh each. */
export default function PeekMirror() {
  const { peekMirror } = useTableModel();
  const { x, z } = TABLE.peekMirror;

  return (
    <group position={[x, TABLE.feltY, z]}>
      <group
        position={peekMirror.node.position}
        quaternion={peekMirror.node.quaternion}
        scale={peekMirror.node.scale}
      >
        {peekMirror.meshes.map((mesh) => (
          <mesh
            key={mesh.name}
            geometry={mesh.geometry}
            material={mesh.material}
            castShadow
            receiveShadow
          />
        ))}
      </group>
    </group>
  );
}
