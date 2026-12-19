import type {
  CompressedArrayTexture,
  Material,
  WebGLProgramParametersWithUniforms,
} from "three";
import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshStandardMaterial,
} from "three";

import { MAX_DECK_COUNT } from "@game/blackjack/rules";
import { DECK } from "@game/cards";

import { RoundedBoxFlat } from "@/scene/common/geometries/RoundedBoxFlat";
import {
  BACK_LAYER,
  CARD_ART_WIDTH,
  CARD_LENGTH,
  CARD_THICKNESS,
  CARD_WIDTH,
} from "@/scene/common/meshes/cards";

/** Every card of the largest shoe, plus the shoe marker. */
export const CARD_CAPACITY = DECK.length * MAX_DECK_COUNT + 1;
export const CARD_LAYER_ATTRIBUTE = "cardLayer";

// The printed outline's corner, measured on the card art: 62 px of the
// source's 750, 21 px of the shipped 256. A smaller radius shows the sheet's
// white outside the printed curve.
const CARD_ART_CORNER_PX = 21;
const CARD_CORNER_RADIUS = (CARD_WIDTH * CARD_ART_CORNER_PX) / CARD_ART_WIDTH;
const CARD_CORNER_SEGMENTS = 6;
const CARD_ROUGHNESS = 0.85;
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

type ShaderSource = Pick<
  WebGLProgramParametersWithUniforms,
  "vertexShader" | "fragmentShader" | "uniforms"
>;

// RoundedBoxFlat builds the card standing up, face toward +z and top toward +y.
// Laid flat, the face points up and the top points away from the player.
function createCardGeometry() {
  return RoundedBoxFlat(
    CARD_WIDTH,
    CARD_LENGTH,
    CARD_THICKNESS,
    CARD_CORNER_RADIUS,
    CARD_CORNER_SEGMENTS,
  ).rotateX(-Math.PI / 2);
}

// A chunk renamed in a later three would otherwise leave the shader
// unpatched, and every card would render blank.
function replaceChunk(shader: string, chunk: string, code: string): string {
  const include = `#include <${chunk}>`;
  if (!shader.includes(include)) {
    throw new Error(`The card shader patch found no ${include}`);
  }
  return shader.replace(include, code);
}

/**
 * Samples the card from the texture array: the instance's layer on the
 * face, the back's layer on the back.
 */
export function patchCardShader(
  shader: ShaderSource,
  texture: CompressedArrayTexture,
  side: CardSide,
): void {
  shader.uniforms.cardFaces = { value: texture };
  shader.vertexShader = replaceChunk(
    shader.vertexShader,
    "common",
    `#include <common>
attribute float ${CARD_LAYER_ATTRIBUTE};
flat varying float vCardLayer;
varying vec2 vCardUv;`,
  );
  shader.vertexShader = replaceChunk(
    shader.vertexShader,
    "uv_vertex",
    `#include <uv_vertex>
vCardUv = uv;
vCardLayer = ${CARD_LAYER_ATTRIBUTE};`,
  );
  shader.fragmentShader = replaceChunk(
    shader.fragmentShader,
    "common",
    `#include <common>
uniform sampler2DArray cardFaces;
flat varying float vCardLayer;
varying vec2 vCardUv;`,
  );
  const layer = side === "back" ? `${BACK_LAYER}.0` : "vCardLayer";
  shader.fragmentShader = replaceChunk(
    shader.fragmentShader,
    "map_fragment",
    `diffuseColor *= texture( cardFaces, vec3( vCardUv, ${layer} ) );`,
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

/** One instanced mesh for every card, with materials in RoundedBoxFlat's group order. */
export function createCardInstances(
  texture: CompressedArrayTexture,
): CardInstances {
  const geometry = createCardGeometry();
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
