import type { Object3D } from "three";

import { isMesh } from "@/scene/common/meshes/gltf/useModelNodes";

/**
 * A model's node where the file puts it. GLTFLoader gives one of several
 * materials as a group with a mesh for each.
 */
export function NodeMeshes({
  node,
  hasShadows = false,
}: {
  readonly node: Object3D;
  readonly hasShadows?: boolean;
}) {
  const meshes = isMesh(node) ? [node] : node.children.filter(isMesh);
  return (
    <group
      position={node.position}
      quaternion={node.quaternion}
      scale={node.scale}
    >
      {meshes.map((mesh) => (
        <mesh
          key={mesh.name}
          geometry={mesh.geometry}
          material={mesh.material}
          castShadow={hasShadows}
          receiveShadow={hasShadows}
        />
      ))}
    </group>
  );
}
