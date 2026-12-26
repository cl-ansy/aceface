import type { Mesh } from "three";

/** One of a model's meshes, where its node puts it. */
export default function ModelMesh({ mesh }: { readonly mesh: Mesh }) {
  return (
    <mesh
      geometry={mesh.geometry}
      material={mesh.material}
      position={mesh.position}
      quaternion={mesh.quaternion}
      scale={mesh.scale}
      castShadow
      receiveShadow
    />
  );
}
