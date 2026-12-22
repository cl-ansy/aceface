import type { BufferGeometry, CompressedArrayTexture, Material } from "three";
import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
} from "three";

import { BACK_LAYER, CARD_CAPACITY } from "@/scene/common/meshes/cards";
import { patchArrayMapShader } from "@/scene/common/shaders/arrayMap";
import type { Foil } from "@/scene/common/shaders/foil";
import { patchFoilShader } from "@/scene/common/shaders/foil";
import type { ShaderSource } from "@/scene/common/shaders/shaderSource";
import { replaceChunk } from "@/scene/common/shaders/shaderSource";

export const CARD_LAYER_ATTRIBUTE = "cardLayer";
export const CARD_SHADOW_STRENGTH_ATTRIBUTE = "cardShadowStrength";

export const CARD_ROUGHNESS = 0.55;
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
  base: [0.92, 0.64, 0.2],
  swing: [0.08, 0.2, 0.13],
  glow: 0.14,
  glintWhiteness: 0.5,
  glintSharpness: 24,
};

export type CardSide = "face" | "back";

const PROGRAM_KEYS: Readonly<Record<CardSide, string>> = {
  face: "card-face",
  back: "card-back",
};

/**
 * What the card layer's frame writes: a matrix and a texture layer per slot,
 * and the slot's shadow on the felt with how dark it is.
 */
export type CardInstances = {
  readonly mesh: InstancedMesh;
  readonly layers: InstancedBufferAttribute;
  readonly shadows: InstancedMesh;
  readonly shadowStrengths: InstancedBufferAttribute;
  /** The shadow node's transform, which holds meshopt's dequantization. */
  readonly shadowNodeMatrix: Matrix4;
};

/**
 * Samples the card from the texture array: the instance's layer on the
 * face, the back's layer on the back, its mark in foil.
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

/** Fades each instance's shadow by its strength. */
export function patchCardShadowShader(shader: ShaderSource): void {
  shader.vertexShader = replaceChunk(
    shader.vertexShader,
    "common",
    `#include <common>
attribute float ${CARD_SHADOW_STRENGTH_ATTRIBUTE};
varying float vCardShadowStrength;`,
  );
  shader.vertexShader = replaceChunk(
    shader.vertexShader,
    "begin_vertex",
    `#include <begin_vertex>
vCardShadowStrength = ${CARD_SHADOW_STRENGTH_ATTRIBUTE};`,
  );
  shader.fragmentShader = replaceChunk(
    shader.fragmentShader,
    "common",
    `#include <common>
varying float vCardShadowStrength;`,
  );
  shader.fragmentShader = replaceChunk(
    shader.fragmentShader,
    "map_fragment",
    `#include <map_fragment>
diffuseColor.a *= vCardShadowStrength;`,
  );
}

function isStandardMaterial(
  material: Material,
): material is MeshStandardMaterial {
  return (
    "isMeshStandardMaterial" in material &&
    material.isMeshStandardMaterial === true
  );
}

/** The shadow model's decal, unlit. It lies a lift over the felt, never offset, which would draw it over a bowed card's ends. */
function createCardShadowMaterial(shadow: Mesh): MeshBasicMaterial {
  const source = Array.isArray(shadow.material)
    ? shadow.material[0]
    : shadow.material;
  const map =
    source !== undefined && isStandardMaterial(source) ? source.map : null;
  if (map === null) {
    throw new Error("The card shadow model has no shadow texture");
  }
  const material = new MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
  });
  material.onBeforeCompile = patchCardShadowShader;
  material.customProgramCacheKey = () => "card-shadow";
  return material;
}

function createCardShadows(
  shadow: Mesh,
): Pick<CardInstances, "shadows" | "shadowStrengths" | "shadowNodeMatrix"> {
  const geometry = shadow.geometry.clone();
  const shadowStrengths = new InstancedBufferAttribute(
    new Float32Array(CARD_CAPACITY),
    1,
  ).setUsage(DynamicDrawUsage);
  geometry.setAttribute(CARD_SHADOW_STRENGTH_ATTRIBUTE, shadowStrengths);
  const shadows = new InstancedMesh(
    geometry,
    createCardShadowMaterial(shadow),
    CARD_CAPACITY,
  );
  shadows.instanceMatrix.setUsage(DynamicDrawUsage);
  shadows.count = 0;
  shadows.frustumCulled = false;
  const shadowNodeMatrix = new Matrix4().compose(
    shadow.position,
    shadow.quaternion,
    shadow.scale,
  );
  return { shadows, shadowStrengths, shadowNodeMatrix };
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
    new MeshStandardMaterial({
      color: CARD_EDGE_COLOR,
      roughness: CARD_EDGE_ROUGHNESS,
    }),
  ];
  const mesh = new InstancedMesh(geometry, materials, CARD_CAPACITY);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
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
  return { mesh, layers, ...createCardShadows(shadow) };
}

export function disposeCardInstances({ mesh, shadows }: CardInstances): void {
  for (const each of [mesh, shadows]) {
    each.geometry.dispose();
    const materials = Array.isArray(each.material)
      ? each.material
      : [each.material];
    for (const material of materials) {
      material.dispose();
    }
    // InstancedMesh.dispose drops the cards' bows, which a remount reusing
    // these instances, as StrictMode's does, still draws with. Their data
    // stays and uploads again, as the instance matrices' does.
    const bows = each.morphTexture;
    each.dispose();
    each.morphTexture = bows;
  }
}
