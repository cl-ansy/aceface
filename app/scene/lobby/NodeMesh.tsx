import type { Mesh } from "three";

/** One of a model's meshes where its node puts it, with its light baked in, so it takes no part in the shadows. */
export function NodeMesh({ mesh }: { readonly mesh: Mesh }) {
  return (
    <mesh
      geometry={mesh.geometry}
      material={mesh.material}
      position={mesh.position}
      quaternion={mesh.quaternion}
      scale={mesh.scale}
    />
  );
}
