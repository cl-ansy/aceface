import type { Mesh } from "three";

/** An outline from useLookOutline, where its mesh's node puts it. It casts no shadow, since its mesh does. */
export default function OutlineMesh({ outline }: { readonly outline: Mesh }) {
  return (
    <mesh
      geometry={outline.geometry}
      material={outline.material}
      position={outline.position}
      quaternion={outline.quaternion}
      scale={outline.scale}
    />
  );
}
