import type { Material, Mesh } from "three";

/** One of a model's meshes where its node puts it, with its light baked in, so it takes no part in the shadows. */
export function NodeMesh({
  mesh,
  material = mesh.material,
}: {
  readonly mesh: Mesh;
  /** In place of its own. */
  readonly material?: Material | Array<Material>;
}) {
  return (
    <mesh
      geometry={mesh.geometry}
      material={material}
      position={mesh.position}
      quaternion={mesh.quaternion}
      scale={mesh.scale}
    />
  );
}
