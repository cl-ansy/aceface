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
  MATTE_CARD_SPECULAR,
  patchCardShader,
} from "@/scene/common/meshes/cardLayer";
import { BACK_LAYER, CARD_CAPACITY } from "@/scene/common/meshes/cards";
import { cardGeometry } from "@/scene/common/meshes/cardGeometry";
import { cardModelStandIn, shadowStandIn } from "@/scene/common/meshes/testing";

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

function cardInstances() {
  return createCardInstances(
    cardTexture(),
    cardGeometry(cardModelStandIn()),
    shadowStandIn(),
  );
}

function patchedStandardShader(side: CardSide, isGlowing?: boolean) {
  const shader = {
    vertexShader: ShaderLib.standard.vertexShader,
    fragmentShader: ShaderLib.standard.fragmentShader,
    uniforms: {},
  };
  patchCardShader(shader, cardTexture(), side, isGlowing);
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

describe("a card's glow", () => {
  const GLOW = "totalEmissiveRadiance +=";

  it.each(["face", "back"] as const)("is on the %s by default", (side) => {
    expect(patchedStandardShader(side).fragmentShader).toContain(GLOW);
  });

  it.each(["face", "back"] as const)("can be left off the %s", (side) => {
    expect(patchedStandardShader(side, false).fragmentShader).not.toContain(
      GLOW,
    );
  });

  it.each(["face", "back"] as const)(
    "compiles the %s without it as a program of its own",
    (side) => {
      const texture = cardTexture();

      expect(
        createCardSideMaterial(texture, side, false).customProgramCacheKey(),
      ).not.toBe(createCardSideMaterial(texture, side).customProgramCacheKey());
    },
  );
});

function reflections(isMatte?: boolean) {
  const { mesh } = createCardInstances(
    cardTexture(),
    cardGeometry(cardModelStandIn()),
    shadowStandIn(),
    true,
    isMatte,
  );
  return [mesh.material]
    .flat()
    .map((material) =>
      "specularIntensity" in material ? material.specularIntensity : null,
    );
}

describe("a matte card", () => {
  it("reflects less on its face, back and edge", () => {
    expect(reflections(true)).toEqual([
      MATTE_CARD_SPECULAR,
      MATTE_CARD_SPECULAR,
      MATTE_CARD_SPECULAR,
    ]);
  });

  it("is off by default", () => {
    expect(reflections()).toEqual([null, null, null]);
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
    const { layers } = cardInstances();

    expect(layers.count).toBe(CARD_CAPACITY);
  });

  it("draws nothing until a card is placed", () => {
    const { mesh } = cardInstances();

    expect(mesh.count).toBe(0);
  });

  it("orders its materials face, back, edge", () => {
    const { mesh } = cardInstances();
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
