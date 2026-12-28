import { describe, expect, it } from "vitest";

import glbDataUrl from "/public/assets/models/Blackjack.glb?inline";
import { TABLE } from "@/lib/table";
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
  const gltf = readGltfJson(glbDataUrl);

  it("has a mesh node for exactly the meshes the scene uses", () => {
    const meshNodes = gltf.nodes
      .filter((node) => node.mesh !== undefined)
      .map((node) => node.name);

    expect(meshNodes.toSorted()).toEqual([...TABLE_MODEL_MESHES].toSorted());
  });

  it("has its felt under the pieces' shadows", () => {
    expect(TABLE.feltY + FELT_SHADOW_LIFT).toBeGreaterThan(
      meshTop(gltf, "TableFelt"),
    );
  });

  it("gives each of the table's zones a material of its own", () => {
    const materials = TABLE_MESHES.map((name) => {
      const node = gltf.nodes.find((each) => each.name === name);
      return gltf.meshes[node?.mesh ?? -1]?.primitives.map(
        (primitive) => gltf.materials[primitive.material ?? -1]?.name,
      );
    });

    expect(materials).toEqual(TABLE_MESHES.map((name) => [name]));
  });

  it("has a card as wide, thick and long as its measures", () => {
    expect(meshSize(gltf, CARD_MESH).map(toTenthMillimetre)).toEqual(
      [CARD_WIDTH, CARD_THICKNESS, CARD_LENGTH].map(toTenthMillimetre),
    );
  });

  it("gives each of the card's primitives one morph target", () => {
    const node = gltf.nodes.find((each) => each.name === CARD_MESH);

    expect(
      gltf.meshes[node?.mesh ?? -1]?.primitives.map(
        (primitive) => primitive.targets?.length,
      ),
    ).toEqual([1, 1, 1]);
  });

  it("bows the card CARD_BOW by its morph target", () => {
    const [, bow = 0] = meshSize(
      gltf,
      CARD_MESH,
      (primitive) => primitive.targets?.[0]?.POSITION,
    );

    expect(toTenthMillimetre(bow)).toBe(toTenthMillimetre(CARD_BOW));
  });

  it("has the card's primitives in face, back, edge order", () => {
    const node = gltf.nodes.find((each) => each.name === CARD_MESH);
    const materials = (gltf.meshes[node?.mesh ?? -1]?.primitives ?? []).map(
      (primitive) => gltf.materials[primitive.material ?? -1]?.name,
    );

    expect(materials).toEqual(CARD_SIDE_MATERIALS);
  });

  it("has a peeker as wide and deep as the table's measures", () => {
    const [width = 0, , depth = 0] = meshSize(gltf, PEEKER_MESH);

    expect([width, depth].map(toTenthMillimetre)).toEqual([
      TABLE.peeker.width,
      TABLE.peeker.depth,
    ]);
  });

  it("has a peeker as high as the table's measures", () => {
    expect(toTenthMillimetre(meshTop(gltf, PEEKER_MESH))).toBe(
      TABLE.peeker.height,
    );
  });
});
