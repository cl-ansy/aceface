import { describe, expect, it } from "vitest";
import {
  CompressedArrayTexture,
  MeshStandardMaterial,
  RGBA_ASTC_4x4_Format,
  ShaderLib,
} from "three";

import { MAX_DECK_COUNT } from "@game/blackjack/rules";

import type { CardSide } from "@/scene/common/meshes/cardLayer";
import {
  CARD_CAPACITY,
  CARD_LAYER_ATTRIBUTE,
  createCardInstances,
  createCardSideMaterial,
  patchCardShader,
} from "@/scene/common/meshes/cardLayer";
import { BACK_LAYER } from "@/scene/common/meshes/cards";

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
    expect(patchedStandardShader("face").fragmentShader).toContain(
      "texture( cardFaces, vec3( vCardUv, vCardLayer ) )",
    );
  });

  it("samples the back's layer on the back", () => {
    expect(patchedStandardShader("back").fragmentShader).toContain(
      `texture( cardFaces, vec3( vCardUv, ${BACK_LAYER}.0 ) )`,
    );
  });

  it("passes the instance's layer to the fragment shader", () => {
    expect(patchedStandardShader("face").vertexShader).toContain(
      `vCardLayer = ${CARD_LAYER_ATTRIBUTE};`,
    );
  });

  it("binds the texture array to the cardFaces uniform", () => {
    const texture = cardTexture();
    const shader = {
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader,
      uniforms: {},
    };

    patchCardShader(shader, texture, "face");

    expect(shader.uniforms).toEqual({ cardFaces: { value: texture } });
  });

  it("throws when a chunk it replaces is missing", () => {
    const shader = {
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader.replace(
        "#include <map_fragment>",
        "",
      ),
      uniforms: {},
    };

    expect(() => {
      patchCardShader(shader, cardTexture(), "face");
    }).toThrow("map_fragment");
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
    const { layers } = createCardInstances(cardTexture());

    expect(layers.count).toBe(CARD_CAPACITY);
  });

  it("draws nothing until a card is placed", () => {
    const { mesh } = createCardInstances(cardTexture());

    expect(mesh.count).toBe(0);
  });

  it("orders its materials face, back, edge", () => {
    const { mesh } = createCardInstances(cardTexture());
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
