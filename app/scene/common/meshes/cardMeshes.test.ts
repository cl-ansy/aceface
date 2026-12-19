import { describe, expect, it } from "vitest";
import type { Mesh } from "three";
import { CompressedTexture, RGBA_ASTC_4x4_Format } from "three";

import type { CardTextureName } from "@/scene/common/meshes/cards";
import { CARD_BACK } from "@/scene/common/meshes/cards";
import { createCardMeshes } from "@/scene/common/meshes/cardMeshes";

function cardTexture(): CompressedTexture {
  return new CompressedTexture([], 1, 1, RGBA_ASTC_4x4_Format);
}

function materialMaps(mesh: Mesh | undefined): Array<unknown> {
  const materials = Array.isArray(mesh?.material) ? mesh.material : [];
  return materials.map((material) => ("map" in material ? material.map : null));
}

describe("createCardMeshes", () => {
  it("throws without a back texture", () => {
    const textures = new Map<CardTextureName, CompressedTexture>([
      ["HA", cardTexture()],
    ]);

    expect(() => createCardMeshes(textures)).toThrow(CARD_BACK);
  });

  it("orders a card's materials face, back, edge", () => {
    const ace = cardTexture();
    const back = cardTexture();
    const textures = new Map<CardTextureName, CompressedTexture>([
      ["HA", ace],
      [CARD_BACK, back],
    ]);

    const meshes = createCardMeshes(textures);

    expect(materialMaps(meshes.HA)).toEqual([ace, back, null]);
  });

  it("gives each card face its own texture", () => {
    const ace = cardTexture();
    const ten = cardTexture();
    const textures = new Map<CardTextureName, CompressedTexture>([
      ["HA", ace],
      ["ST", ten],
      [CARD_BACK, cardTexture()],
    ]);

    const meshes = createCardMeshes(textures);

    expect([materialMaps(meshes.HA)[0], materialMaps(meshes.ST)[0]]).toEqual([
      ace,
      ten,
    ]);
  });

  it("shows the back material on both sides of the back mesh", () => {
    const textures = new Map<CardTextureName, CompressedTexture>([
      [CARD_BACK, cardTexture()],
    ]);

    const meshes = createCardMeshes(textures);
    const materials = meshes[CARD_BACK]?.material;

    expect(Array.isArray(materials) && materials[0] === materials[1]).toBe(
      true,
    );
  });
});
