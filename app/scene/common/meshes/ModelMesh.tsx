import type { Material, Mesh } from "three";

/** One of a model's meshes, where its node puts it, in its own material unless given another. */
export default function ModelMesh({
  mesh,
  material = mesh.material,
}: {
  readonly mesh: Mesh;
  readonly material?: Material | Array<Material>;
}) {
  return (
    <mesh
      geometry={mesh.geometry}
      material={material}
      position={mesh.position}
      quaternion={mesh.quaternion}
      scale={mesh.scale}
      castShadow
      receiveShadow
    />
  );
}
