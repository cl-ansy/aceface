import type { BufferGeometry, CompressedArrayTexture, Material } from "three";
import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshStandardMaterial,
} from "three";

import type { ShaderSource } from "@/scene/common/meshes/arrayMap";
import { patchArrayMapShader } from "@/scene/common/meshes/arrayMap";
import { BACK_LAYER, CARD_CAPACITY } from "@/scene/common/meshes/cards";

export const CARD_LAYER_ATTRIBUTE = "cardLayer";

export const CARD_ROUGHNESS = 0.85;
const CARD_EDGE_COLOR = "white";

export type CardSide = "face" | "back";

const PROGRAM_KEYS: Readonly<Record<CardSide, string>> = {
  face: "card-face",
  back: "card-back",
};

/** What the card layer's frame writes: a matrix and a texture layer per slot. */
export type CardInstances = {
  readonly mesh: InstancedMesh;
  readonly layers: InstancedBufferAttribute;
};

/**
 * Samples the card from the texture array: the instance's layer on the
 * face, the back's layer on the back.
 */
export function patchCardShader(
  shader: ShaderSource,
  texture: CompressedArrayTexture,
  side: CardSide,
): void {
  patchArrayMapShader(
    shader,
    texture,
    side === "back"
      ? { fixed: BACK_LAYER }
      : { attribute: CARD_LAYER_ATTRIBUTE },
  );
}

export function createCardSideMaterial(
  texture: CompressedArrayTexture,
  side: CardSide,
): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: CARD_ROUGHNESS });
  material.onBeforeCompile = (shader) => {
    patchCardShader(shader, texture, side);
  };
  material.customProgramCacheKey = () => PROGRAM_KEYS[side];
  return material;
}

/** One instanced mesh for every card, with materials in the card model's face, back, edge order. */
export function createCardInstances(
  texture: CompressedArrayTexture,
  card: BufferGeometry,
): CardInstances {
  // A copy, since it takes the layer attribute and goes with the mesh, and
  // the card's geometry is shared.
  const geometry = card.clone();
  const layers = new InstancedBufferAttribute(
    new Float32Array(CARD_CAPACITY),
    1,
  ).setUsage(DynamicDrawUsage);
  geometry.setAttribute(CARD_LAYER_ATTRIBUTE, layers);
  const materials: Array<Material> = [
    createCardSideMaterial(texture, "face"),
    createCardSideMaterial(texture, "back"),
    new MeshStandardMaterial({
      color: CARD_EDGE_COLOR,
      roughness: CARD_ROUGHNESS,
    }),
  ];
  const mesh = new InstancedMesh(geometry, materials, CARD_CAPACITY);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.count = 0;
  // three computes an InstancedMesh's bounding sphere once and never again,
  // so culling would test the cards against where they were before the deal:
  // nowhere, centred on the origin. Cards would then vanish whenever the
  // origin is out of view, such as zoomed in on a seat.
  mesh.frustumCulled = false;
  return { mesh, layers };
}

export function disposeCardInstances({ mesh }: CardInstances): void {
  mesh.geometry.dispose();
  const materials = Array.isArray(mesh.material)
    ? mesh.material
    : [mesh.material];
  for (const material of materials) {
    material.dispose();
  }
  mesh.dispose();
}
