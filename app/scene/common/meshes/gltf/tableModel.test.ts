import { describe, expect, it } from "vitest";

import { readAsset } from "@/lib/testing/readAsset";
import {
  CARD_MESH,
  TABLE_MODEL_MESHES,
  TABLE_MODEL_PATH,
} from "@/scene/common/meshes/gltf/tableModel";
import { readGltfJson } from "@/scene/common/meshes/gltf/testing";

// The card's materials in the order cardGeometry merges its primitives,
// which is the order createCardInstances gives their materials.
const CARD_SIDE_MATERIALS = ["CardFace", "CardBack", "CardEdge"];

const gltf = readGltfJson(await readAsset(TABLE_MODEL_PATH));

describe("Blackjack.glb", () => {
  it("has a mesh node for exactly the meshes the scene uses", () => {
    const meshNodes = gltf.nodes
      .filter((node) => node.mesh !== undefined)
      .map((node) => node.name);

    expect(meshNodes.toSorted()).toEqual([...TABLE_MODEL_MESHES].toSorted());
  });

  it("gives each of the card's primitives one morph target", () => {
    const node = gltf.nodes.find((each) => each.name === CARD_MESH);

    expect(
      gltf.meshes[node?.mesh ?? -1]?.primitives.map(
        (primitive) => primitive.targets?.length,
      ),
    ).toEqual([1, 1, 1]);
  });

  it("has the card's primitives in face, back, edge order", () => {
    const node = gltf.nodes.find((each) => each.name === CARD_MESH);
    const materials = (gltf.meshes[node?.mesh ?? -1]?.primitives ?? []).map(
      (primitive) => gltf.materials[primitive.material ?? -1]?.name,
    );

    expect(materials).toEqual(CARD_SIDE_MATERIALS);
  });
});
