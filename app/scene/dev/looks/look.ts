import type { ReactNode } from "react";
import type { Material, Mesh, MeshStandardMaterial, Texture } from "three";

/** What a look draws the table with, in place of the pack's materials and lights. */
export type Look = {
  readonly label: string;
  /** A new material for one of TABLE_MESHES or the stool. The scene disposes it. */
  readonly createMaterial: (mesh: Mesh) => Material;
  /** A new material for the floor. The scene disposes it. */
  readonly createFloorMaterial: () => Material;
  /** The background and the fog. */
  readonly roomColor: string;
  /** In place of the lamp and the edge lights. The environment stays, for the cards and chips. */
  readonly lights: ReactNode;
  /** A line round the table's parts and the stools, its width in the scene's units. */
  readonly outline?: { readonly color: string; readonly width: number };
};

/** The entry for a mesh in a look's table of colours or tones, by the mesh's name. */
export function forMesh<Value>(
  values: Readonly<Record<string, Value>>,
  mesh: Mesh,
): Value {
  const value = values[mesh.name];
  if (value === undefined) {
    throw new Error(`The look has nothing for ${mesh.name}`);
  }
  return value;
}

function isStandardMaterial(
  material: Material | Array<Material>,
): material is MeshStandardMaterial {
  return "isMeshStandardMaterial" in material;
}

/** The base colour map the model gives a mesh. */
export function baseColorMap(mesh: Mesh): Texture {
  if (!isStandardMaterial(mesh.material) || mesh.material.map === null) {
    throw new Error(`${mesh.name} has no base colour map`);
  }
  return mesh.material.map;
}
