import { describe, expect, it } from "vitest";
import {
  CompressedArrayTexture,
  MeshStandardMaterial,
  RGBA_ASTC_4x4_Format,
  ShaderLib,
} from "three";

import { MAX_DECK_COUNT } from "@aceface/engine/blackjack";

import type { CardSide } from "@/scene/common/meshes/cardLayer";
import {
  CARD_LAYER_ATTRIBUTE,
  createCardInstances,
  createCardSideMaterial,
  patchCardShader,
} from "@/scene/common/meshes/cardLayer";
import { BACK_LAYER, CARD_CAPACITY } from "@/scene/common/meshes/cards";
import { cardGeometry } from "@/scene/common/meshes/cardGeometry";
import { cardModelStandIn } from "@/scene/common/meshes/testing";

const LAYER_COUNT = 53;

function cardTexture(): CompressedArrayTexture {
  return new CompressedArrayTexture(
    [],
    1,
    1,
    LAYER_COUNT,
    RGBA_ASTC_4x4_Format,
  );
}

function patchedStandardShader(side: CardSide) {
  const shader = {
    vertexShader: ShaderLib.standard.vertexShader,
    fragmentShader: ShaderLib.standard.fragmentShader,
    uniforms: {},
  };
  patchCardShader(shader, cardTexture(), side);
  return shader;
}

describe("patchCardShader", () => {
  it("samples the instance's layer on the face", () => {
    expect(patchedStandardShader("face").vertexShader).toContain(
      `vArrayMapLayer = ${CARD_LAYER_ATTRIBUTE};`,
    );
  });

  it("samples the back's layer on the back", () => {
    expect(patchedStandardShader("back").fragmentShader).toContain(
      `vec3( vArrayMapUv, ${BACK_LAYER}.0 )`,
    );
  });
});

describe("createCardSideMaterial", () => {
  it("compiles the face and the back as different programs", () => {
    const texture = cardTexture();

    const keys = [
      createCardSideMaterial(texture, "face").customProgramCacheKey(),
      createCardSideMaterial(texture, "back").customProgramCacheKey(),
      new MeshStandardMaterial().customProgramCacheKey(),
    ];

    expect(new Set(keys).size).toBe(3);
  });
});

describe("createCardInstances", () => {
  it("holds every card of the largest shoe and the shoe marker", () => {
    expect(CARD_CAPACITY).toBe(52 * MAX_DECK_COUNT + 1);
  });

  it("gives every slot a layer", () => {
    const { layers } = createCardInstances(
      cardTexture(),
      cardGeometry(cardModelStandIn()),
    );

    expect(layers.count).toBe(CARD_CAPACITY);
  });

  it("draws nothing until a card is placed", () => {
    const { mesh } = createCardInstances(
      cardTexture(),
      cardGeometry(cardModelStandIn()),
    );

    expect(mesh.count).toBe(0);
  });

  it("orders its materials face, back, edge", () => {
    const { mesh } = createCardInstances(
      cardTexture(),
      cardGeometry(cardModelStandIn()),
    );
    const materials = Array.isArray(mesh.material) ? mesh.material : [];

    expect(
      materials.map((material) => material.customProgramCacheKey()),
    ).toEqual([
      "card-face",
      "card-back",
      new MeshStandardMaterial().customProgramCacheKey(),
    ]);
  });
});
