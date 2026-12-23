import { describe, expect, it } from "vitest";
import { z } from "zod";

import glbDataUrl from "/public/assets/models/Blackjack.glb?inline";
import { TABLE } from "@/lib/table";
import { CHIP_DIAMETER, CHIP_THICKNESS } from "@/scene/blackjack/chips";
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
  CHIP_MESH,
  CHIP_SHADOW_MESH,
  FLOAT_CHIP_MESH,
  PEEKER_MESH,
  TABLE_MESHES,
  TABLE_MODEL_MESHES,
} from "@/scene/common/meshes/gltf/tableModel";
import {
  PEEKER_DEPTH,
  PEEKER_HEIGHT,
  PEEKER_WIDTH,
} from "@/scene/common/meshes/peeker";

// GLB layout: a 12-byte header starting with the magic, then the JSON chunk's
// length and type, then the JSON itself (glTF 2.0 spec, section 4.4).
const GLB_MAGIC = 0x46_54_6c_67; // "glTF"
const JSON_CHUNK_TYPE = 0x4e_4f_53_4a; // "JSON"
const JSON_CHUNK_LENGTH_OFFSET = 12;
const JSON_CHUNK_TYPE_OFFSET = 16;
const JSON_CHUNK_DATA_OFFSET = 20;

// The card's materials in the order cardGeometry merges its primitives,
// which is the order createCardInstances gives their materials.
const CARD_SIDE_MATERIALS = ["CardFace", "CardBack", "CardEdge"];
// The chip's 32 sides, a quad each.
const FLOAT_CHIP_TRIANGLES = 64;
// Scene units are about a decimetre, so thousandths are tenths of a
// millimetre, fine enough for the chip's 3.5 mm.
const THOUSANDTHS = 1000;

function toTenthMillimetre(size: number): number {
  return Math.round(size * THOUSANDTHS) / THOUSANDTHS;
}
// meshopt stores positions as normalized int16, dequantized by the node's
// scale and translation (glTF 2.0 spec, section 3.11).
const NORMALIZED_INT16 = 5122;
const INT16_MAX = 32_767;

const vector = z.tuple([z.number(), z.number(), z.number()]);
const gltfJsonSchema = z.object({
  nodes: z.array(
    z.object({
      name: z.string(),
      mesh: z.number().optional(),
      scale: vector.optional(),
      translation: vector.optional(),
    }),
  ),
  meshes: z.array(
    z.object({
      primitives: z.array(
        z.object({
          attributes: z.object({ POSITION: z.number() }),
          targets: z.array(z.object({ POSITION: z.number() })).optional(),
          indices: z.number().optional(),
          material: z.number().optional(),
        }),
      ),
    }),
  ),
  materials: z.array(z.object({ name: z.string() })),
  accessors: z.array(
    z.object({
      componentType: z.number(),
      normalized: z.boolean().optional(),
      count: z.number(),
      min: vector.optional(),
      max: vector.optional(),
    }),
  ),
});
type GltfJson = z.infer<typeof gltfJsonSchema>;

function readGltfJson(dataUrl: string): GltfJson {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  if (view.getUint32(0, true) !== GLB_MAGIC) {
    throw new Error("Blackjack.glb doesn't start with the GLB magic");
  }
  if (view.getUint32(JSON_CHUNK_TYPE_OFFSET, true) !== JSON_CHUNK_TYPE) {
    throw new Error("Blackjack.glb's first chunk isn't JSON");
  }
  const length = view.getUint32(JSON_CHUNK_LENGTH_OFFSET, true);
  const json = bytes.subarray(
    JSON_CHUNK_DATA_OFFSET,
    JSON_CHUNK_DATA_OFFSET + length,
  );
  return gltfJsonSchema.parse(JSON.parse(new TextDecoder().decode(json)));
}

type GltfPrimitive = GltfJson["meshes"][number]["primitives"][number];

/** A mesh's size across all its primitives, with its node's scale: of its positions, or of what another accessor of theirs holds. */
function meshSize(
  gltf: GltfJson,
  name: string,
  accessorOf: (primitive: GltfPrimitive) => number | undefined = (primitive) =>
    primitive.attributes.POSITION,
): ReadonlyArray<number> {
  const node = gltf.nodes.find((each) => each.name === name);
  const positions = (gltf.meshes[node?.mesh ?? -1]?.primitives ?? []).map(
    (primitive) => gltf.accessors[accessorOf(primitive) ?? -1],
  );
  if (!node || positions.length === 0) {
    throw new Error(`Blackjack.glb has no bounded mesh named ${name}`);
  }
  const scale = node.scale ?? [1, 1, 1];
  return [0, 1, 2].map((axis) => {
    const ends = positions.map((position) => {
      if (!position?.min || !position.max) {
        throw new Error(`${name} has a primitive with no bounds`);
      }
      const divisor =
        position.normalized && position.componentType === NORMALIZED_INT16
          ? INT16_MAX
          : 1;
      return {
        min: (position.min[axis] ?? 0) / divisor,
        max: (position.max[axis] ?? 0) / divisor,
      };
    });
    const min = Math.min(...ends.map((end) => end.min));
    const max = Math.max(...ends.map((end) => end.max));
    return (max - min) * (scale[axis] ?? 1);
  });
}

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

  it("has a chip CHIP_DIAMETER across", () => {
    const [width = 0, , depth = 0] = meshSize(
      readGltfJson(glbDataUrl),
      CHIP_MESH,
    );

    expect(toTenthMillimetre(Math.max(width, depth))).toBe(CHIP_DIAMETER);
  });

  it("has a chip CHIP_THICKNESS thick", () => {
    const [, height = 0] = meshSize(readGltfJson(glbDataUrl), CHIP_MESH);

    expect(toTenthMillimetre(height)).toBe(CHIP_THICKNESS);
  });

  it("has a chip shadow wider than the chip", () => {
    const [width = 0, , depth = 0] = meshSize(
      readGltfJson(glbDataUrl),
      CHIP_SHADOW_MESH,
    );

    expect(Math.min(width, depth)).toBeGreaterThan(CHIP_DIAMETER);
  });

  it("has a float chip of the chip's rim alone", () => {
    const gltf = readGltfJson(glbDataUrl);
    const node = gltf.nodes.find((each) => each.name === FLOAT_CHIP_MESH);
    const indices = gltf.meshes[node?.mesh ?? -1]?.primitives[0]?.indices ?? -1;

    expect((gltf.accessors[indices]?.count ?? 0) / 3).toBe(
      FLOAT_CHIP_TRIANGLES,
    );
  });

  it("has a peeker of PEEKER_WIDTH and PEEKER_DEPTH", () => {
    const [width = 0, , depth = 0] = meshSize(
      readGltfJson(glbDataUrl),
      PEEKER_MESH,
    );

    expect([width, depth].map(toTenthMillimetre)).toEqual([
      PEEKER_WIDTH,
      PEEKER_DEPTH,
    ]);
  });

  it("has its peeker PEEKER_HEIGHT over its origin", () => {
    expect(meshTop(readGltfJson(glbDataUrl), PEEKER_MESH)).toBeCloseTo(
      PEEKER_HEIGHT,
      5,
    );
  });

  it("has its peeker over the pieces' shadows", () => {
    expect(PEEKER_HEIGHT).toBeGreaterThan(FELT_SHADOW_LIFT);
  });
});
