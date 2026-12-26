import { describe, expect, it } from "vitest";

import glbDataUrl from "/public/assets/models/Blackjack.glb?inline";
import { TABLE } from "@/lib/table";
import { CARD_SIDES } from "@/scene/common/meshes/cardGeometry";
import {
  CARD_BOW,
  CARD_LENGTH,
  CARD_THICKNESS,
  CARD_WIDTH,
} from "@/scene/common/meshes/cards";
import { FELT_SHADOW_LIFT } from "@/scene/common/meshes/feltShadow";
import {
  CARD_MESH,
  PEEKER_MESH,
  PEEKER_SHADOW_MESH,
  TABLE_MESHES,
  TABLE_MODEL_MESHES,
} from "@/scene/common/meshes/gltf/tableModel";
import {
  INT16_MAX,
  meshSize,
  readGltfJson,
  toTenthMillimetre,
} from "@/scene/common/meshes/gltf/testing";
import type { GltfJson } from "@/scene/common/meshes/gltf/testing";

// The card's materials in the order cardGeometry merges its primitives,
// which is the order createCardInstances gives their materials.
const CARD_SIDE_MATERIALS = ["CardFace", "CardBack", "CardEdge"];
const PEEKER_WINDOW_MATERIAL = "PeekerWindow";

/** The highest point of a mesh, in the scene's units. */
function meshTop(gltf: GltfJson, name: string): number {
  const node = gltf.nodes.find((each) => each.name === name);
  const primitives = gltf.meshes[node?.mesh ?? -1]?.primitives ?? [];
  const tops = primitives.map((primitive) => {
    const max = gltf.accessors[primitive.attributes.POSITION]?.max;
    if (!max) {
      throw new Error(`${name} has a primitive with no bounds`);
    }
    return max[1] / INT16_MAX;
  });
  return (
    Math.max(...tops) * (node?.scale?.[1] ?? 1) + (node?.translation?.[1] ?? 0)
  );
}

describe("Blackjack.glb", () => {
  it("has a mesh node for exactly the meshes the scene uses", () => {
    const meshNodes = readGltfJson(glbDataUrl)
      .nodes.filter((node) => node.mesh !== undefined)
      .map((node) => node.name);

    expect(meshNodes.toSorted()).toEqual([...TABLE_MODEL_MESHES].toSorted());
  });

  it("has its felt under the pieces' shadows", () => {
    expect(TABLE.feltY + FELT_SHADOW_LIFT).toBeGreaterThan(
      meshTop(readGltfJson(glbDataUrl), "TableFelt"),
    );
  });

  it("gives each of the table's zones a material of its own", () => {
    const gltf = readGltfJson(glbDataUrl);
    const materials = TABLE_MESHES.map((name) => {
      const node = gltf.nodes.find((each) => each.name === name);
      return gltf.meshes[node?.mesh ?? -1]?.primitives.map(
        (primitive) => gltf.materials[primitive.material ?? -1]?.name,
      );
    });

    expect(materials).toEqual(TABLE_MESHES.map((name) => [name]));
  });

  it("has a card CARD_WIDTH wide", () => {
    const [width = 0] = meshSize(readGltfJson(glbDataUrl), CARD_MESH);

    expect(toTenthMillimetre(width)).toBe(toTenthMillimetre(CARD_WIDTH));
  });

  it("has a card CARD_THICKNESS thick", () => {
    const [, thickness = 0] = meshSize(readGltfJson(glbDataUrl), CARD_MESH);

    expect(toTenthMillimetre(thickness)).toBe(
      toTenthMillimetre(CARD_THICKNESS),
    );
  });

  it("gives each of the card's primitives one morph target", () => {
    const gltf = readGltfJson(glbDataUrl);
    const node = gltf.nodes.find((each) => each.name === CARD_MESH);

    expect(
      gltf.meshes[node?.mesh ?? -1]?.primitives.map(
        (primitive) => primitive.targets?.length,
      ),
    ).toEqual([1, 1, 1]);
  });

  it("bows the card CARD_BOW by its morph target", () => {
    const [, bow = 0] = meshSize(
      readGltfJson(glbDataUrl),
      CARD_MESH,
      (primitive) => primitive.targets?.[0]?.POSITION,
    );

    expect(toTenthMillimetre(bow)).toBe(toTenthMillimetre(CARD_BOW));
  });

  it("has a card CARD_LENGTH long", () => {
    const [, , length = 0] = meshSize(readGltfJson(glbDataUrl), CARD_MESH);

    expect(toTenthMillimetre(length)).toBe(toTenthMillimetre(CARD_LENGTH));
  });

  it("has a card of three primitives, its face, back and edge", () => {
    const gltf = readGltfJson(glbDataUrl);
    const node = gltf.nodes.find((each) => each.name === CARD_MESH);

    expect(gltf.meshes[node?.mesh ?? -1]?.primitives).toHaveLength(CARD_SIDES);
  });

  it("has the card's primitives in face, back, edge order", () => {
    const gltf = readGltfJson(glbDataUrl);
    const node = gltf.nodes.find((each) => each.name === CARD_MESH);
    const materials = (gltf.meshes[node?.mesh ?? -1]?.primitives ?? []).map(
      (primitive) => gltf.materials[primitive.material ?? -1]?.name,
    );

    expect(materials).toEqual(CARD_SIDE_MATERIALS);
  });

  it("has a peeker as wide and deep as the table's measures", () => {
    const [width = 0, , depth = 0] = meshSize(
      readGltfJson(glbDataUrl),
      PEEKER_MESH,
    );

    expect([width, depth].map(toTenthMillimetre)).toEqual([
      TABLE.peeker.width,
      TABLE.peeker.depth,
    ]);
  });

  it("has a peeker as high as the table's measures", () => {
    expect(
      toTenthMillimetre(meshTop(readGltfJson(glbDataUrl), PEEKER_MESH)),
    ).toBe(TABLE.peeker.height);
  });

  it("has a peeker shadow wider than the peeker", () => {
    const [width = 0] = meshSize(readGltfJson(glbDataUrl), PEEKER_SHADOW_MESH);

    expect(width).toBeGreaterThan(TABLE.peeker.width);
  });

  it("has a peeker window nothing shows through", () => {
    const window = readGltfJson(glbDataUrl).materials.find(
      ({ name }) => name === PEEKER_WINDOW_MATERIAL,
    );

    expect([window?.alphaMode, Object.keys(window?.extensions ?? {})]).toEqual([
      "OPAQUE",
      ["KHR_materials_clearcoat"],
    ]);
  });
});
