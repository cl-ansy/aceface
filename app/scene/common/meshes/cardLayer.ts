import type {
  BufferGeometry,
  CompressedArrayTexture,
  Material,
  MeshStandardMaterial,
  MeshStandardMaterialParameters,
} from "three";
import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshPhysicalMaterial,
} from "three";

import { BACK_LAYER, CARD_CAPACITY } from "@/scene/common/meshes/cards";
import type { FeltShadows } from "@/scene/common/meshes/feltShadow";
import {
  createFeltShadows,
  disposeFeltShadows,
} from "@/scene/common/meshes/feltShadow";
import {
  listArrayMap,
  patchArrayMapShader,
} from "@/scene/common/shaders/arrayMap";
import type { Foil } from "@/scene/common/shaders/foil";
import { CARD_BACK_GOLD, patchFoilShader } from "@/scene/common/shaders/foil";
import type { ShaderSource } from "@/scene/common/shaders/shaderSource";

export const CARD_LAYER_ATTRIBUTE = "cardLayer";

export const CARD_ROUGHNESS = 0.55;
/** The share of a plain surface's reflection a card keeps, so the lamp over the table doesn't wash its print out. */
export const CARD_SPECULAR = 0.3;
const CARD_EDGE_COLOR = "#dcdad4";
const CARD_EDGE_ROUGHNESS = 0.45;

/** The mark is the only bright art inside the back's white margin, so its own brightness is the mask. */
export const CARD_BACK_FOIL: Foil = {
  mask: `  const float WHITE_MARGIN = 0.07;
  // How bright the art is where foil starts and where it's solid. The baked
  // lattice peaks at 0.27, so a brighter one would start turning to foil.
  const float FOIL_FROM = 0.3;
  const float FOIL_FULL = 0.6;
  const vec3 LUMINANCE = vec3( 0.2126, 0.7152, 0.0722 );
  vec2 art = vArrayMapUv;
  vec2 inset = min( art, 1.0 - art );
  float foil = step( WHITE_MARGIN, min( inset.x, inset.y ) )
    * smoothstep( FOIL_FROM, FOIL_FULL, dot( diffuseColor.rgb, LUMINANCE ) );`,
  ...CARD_BACK_GOLD,
};

export type CardSide = "face" | "back";

const PROGRAM_KEYS: Readonly<Record<CardSide, string>> = {
  face: "card-face",
  back: "card-back",
};

/**
 * What the card layer's frame writes: a matrix and a texture layer per slot,
 * and the slot's shadow on the felt.
 */
export type CardInstances = {
  readonly mesh: InstancedMesh;
  readonly layers: InstancedBufferAttribute;
  readonly shadows: FeltShadows;
};

/**
 * Samples the card from the texture array: the instance's layer on the
 * face, and the back's layer on the back, its mark in foil. Both show only
 * what light falls on them.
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
  if (side === "back") {
    patchFoilShader(shader, CARD_BACK_FOIL);
  }
}

/** Three's standard material has no say in how much it reflects, so a card's is physical. */
export function createPaperMaterial(
  parameters: MeshStandardMaterialParameters,
): MeshStandardMaterial {
  return new MeshPhysicalMaterial({
    ...parameters,
    specularIntensity: CARD_SPECULAR,
  });
}

export function createCardSideMaterial(
  texture: CompressedArrayTexture,
  side: CardSide,
): MeshStandardMaterial {
  const material = createPaperMaterial({ roughness: CARD_ROUGHNESS });
  listArrayMap(material, texture);
  material.onBeforeCompile = (shader) => {
    patchCardShader(shader, texture, side);
  };
  material.customProgramCacheKey = () => PROGRAM_KEYS[side];
  return material;
}

/** setMorphAt reads an instance's influences off a mesh's. */
const bowSource = new Mesh();

/** Bends a card `bow` of the way from flat to the model's bow. */
export function setCardBow(mesh: InstancedMesh, slot: number, bow: number) {
  bowSource.morphTargetInfluences = [bow];
  mesh.setMorphAt(slot, bowSource);
  if (mesh.morphTexture !== null) {
    mesh.morphTexture.needsUpdate = true;
  }
}

/**
 * One instanced mesh for every card, with materials in the card model's
 * face, back, edge order, and one for their shadows on the felt.
 */
export function createCardInstances(
  texture: CompressedArrayTexture,
  card: BufferGeometry,
  shadow: Mesh,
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
    createPaperMaterial({
      color: CARD_EDGE_COLOR,
      roughness: CARD_EDGE_ROUGHNESS,
    }),
  ];
  const mesh = new InstancedMesh(geometry, materials, CARD_CAPACITY);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.receiveShadow = true;
  // setMorphAt makes the instances' morph texture as long as the mesh's
  // count, so every instance gets its bow before the count drops.
  for (let slot = 0; slot < CARD_CAPACITY; slot++) {
    setCardBow(mesh, slot, 0);
  }
  mesh.count = 0;
  // three computes an InstancedMesh's bounding sphere once and never again,
  // so culling would test the cards against where they were before the deal:
  // nowhere, centred on the origin. Cards would then vanish whenever the
  // origin is out of view, such as zoomed in on a seat.
  mesh.frustumCulled = false;
  return {
    mesh,
    layers,
    shadows: createFeltShadows(shadow, CARD_CAPACITY),
  };
}

export function disposeCardInstances({ mesh, shadows }: CardInstances): void {
  mesh.geometry.dispose();
  const materials = Array.isArray(mesh.material)
    ? mesh.material
    : [mesh.material];
  for (const material of materials) {
    material.dispose();
  }
  // InstancedMesh.dispose drops the cards' bows, which a remount reusing
  // these instances, as StrictMode's does, still draws with. Their data
  // stays and uploads again, as the instance matrices' does.
  const bows = mesh.morphTexture;
  mesh.dispose();
  mesh.morphTexture = bows;
  disposeFeltShadows(shadows);
}
