import { describe, expect, it } from "vitest";
import {
  CompressedArrayTexture,
  Mesh,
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
  disposeCardInstances,
  patchCardShader,
  setCardBow,
} from "@/scene/common/meshes/cardLayer";
import { BACK_LAYER, CARD_CAPACITY } from "@/scene/common/meshes/cards";
import { cardGeometry } from "@/scene/common/meshes/cardGeometry";
import { cardModelStandIn, shadowStandIn } from "@/scene/common/meshes/testing";

const FACE_GLOW = "totalEmissiveRadiance += diffuseColor.rgb";
const LAYER_COUNT = 53;
const BENT_SLOT = 7;
const HALF_BOW = 0.5;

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

  it("prints foil on the back", () => {
    expect(patchedStandardShader("back").fragmentShader).toContain("vFoilView");
  });

  it("leaves the face without foil", () => {
    expect(patchedStandardShader("face").fragmentShader).not.toContain(
      "vFoilView",
    );
  });

  it("lights the face with its own art", () => {
    expect(patchedStandardShader("face").fragmentShader).toContain(FACE_GLOW);
  });

  it("leaves the back without the face's glow", () => {
    expect(patchedStandardShader("back").fragmentShader).not.toContain(
      FACE_GLOW,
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
      shadowStandIn(),
    );

    expect(layers.count).toBe(CARD_CAPACITY);
  });

  it("gives every slot a bow", () => {
    const { mesh } = createCardInstances(
      cardTexture(),
      cardGeometry(cardModelStandIn()),
      shadowStandIn(),
    );

    expect(mesh.morphTexture?.image.height).toBe(CARD_CAPACITY);
  });

  it("bends a card by the bow it's given", () => {
    const { mesh } = createCardInstances(
      cardTexture(),
      cardGeometry(cardModelStandIn()),
      shadowStandIn(),
    );
    const bent = new Mesh();
    bent.morphTargetInfluences = [0];

    setCardBow(mesh, BENT_SLOT, HALF_BOW);
    mesh.getMorphAt(BENT_SLOT, bent);

    expect(bent.morphTargetInfluences).toEqual([HALF_BOW]);
  });

  it("keeps the cards' bows through a dispose, for a remount", () => {
    const instances = createCardInstances(
      cardTexture(),
      cardGeometry(cardModelStandIn()),
      shadowStandIn(),
    );
    const bent = new Mesh();
    bent.morphTargetInfluences = [0];
    setCardBow(instances.mesh, BENT_SLOT, HALF_BOW);

    disposeCardInstances(instances);
    instances.mesh.getMorphAt(BENT_SLOT, bent);

    expect(bent.morphTargetInfluences).toEqual([HALF_BOW]);
  });

  it("draws nothing until a card is placed", () => {
    const { mesh } = createCardInstances(
      cardTexture(),
      cardGeometry(cardModelStandIn()),
      shadowStandIn(),
    );

    expect(mesh.count).toBe(0);
  });

  it("takes the shadows of the chips beside it", () => {
    const { mesh } = createCardInstances(
      cardTexture(),
      cardGeometry(cardModelStandIn()),
      shadowStandIn(),
    );

    expect(mesh.receiveShadow).toBe(true);
  });

  it("orders its materials face, back, edge", () => {
    const { mesh } = createCardInstances(
      cardTexture(),
      cardGeometry(cardModelStandIn()),
      shadowStandIn(),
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
