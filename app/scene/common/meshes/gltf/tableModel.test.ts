import { describe, expect, it } from "vitest";
import { z } from "zod";

import glbDataUrl from "/public/assets/models/Blackjack.glb?inline";
import { CHIP_DIAMETER, CHIP_THICKNESS } from "@/scene/blackjack/chips";
import {
  CHIP_MESH,
  FLOAT_CHIP_MESH,
  TABLE_MODEL_MESHES,
} from "@/scene/common/meshes/gltf/tableModel";

// GLB layout: a 12-byte header starting with the magic, then the JSON chunk's
// length and type, then the JSON itself (glTF 2.0 spec, section 4.4).
const GLB_MAGIC = 0x46_54_6c_67; // "glTF"
const JSON_CHUNK_TYPE = 0x4e_4f_53_4a; // "JSON"
const JSON_CHUNK_LENGTH_OFFSET = 12;
const JSON_CHUNK_TYPE_OFFSET = 16;
const JSON_CHUNK_DATA_OFFSET = 20;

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
    }),
  ),
  meshes: z.array(
    z.object({
      primitives: z.array(
        z.object({
          attributes: z.object({ POSITION: z.number() }),
          indices: z.number().optional(),
        }),
      ),
    }),
  ),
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

/** A mesh node's width, height and depth in scene units. */
function meshSize(gltf: GltfJson, name: string): ReadonlyArray<number> {
  const node = gltf.nodes.find((each) => each.name === name);
  const mesh = gltf.meshes[node?.mesh ?? -1];
  const position =
    gltf.accessors[mesh?.primitives[0]?.attributes.POSITION ?? -1];
  if (!node || !position?.min || !position.max) {
    throw new Error(`Blackjack.glb has no bounded mesh named ${name}`);
  }
  const divisor =
    position.normalized && position.componentType === NORMALIZED_INT16
      ? INT16_MAX
      : 1;
  const [scaleX, scaleY, scaleZ] = node.scale ?? [1, 1, 1];
  const [minX, minY, minZ] = position.min;
  const [maxX, maxY, maxZ] = position.max;
  return [
    ((maxX - minX) / divisor) * scaleX,
    ((maxY - minY) / divisor) * scaleY,
    ((maxZ - minZ) / divisor) * scaleZ,
  ];
}

describe("Blackjack.glb", () => {
  it("has a mesh node for exactly the meshes the scene uses", () => {
    const meshNodes = readGltfJson(glbDataUrl)
      .nodes.filter((node) => node.mesh !== undefined)
      .map((node) => node.name);

    expect(meshNodes.toSorted()).toEqual([...TABLE_MODEL_MESHES].toSorted());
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

  it("has a float chip of the chip's rim alone", () => {
    const gltf = readGltfJson(glbDataUrl);
    const node = gltf.nodes.find((each) => each.name === FLOAT_CHIP_MESH);
    const indices = gltf.meshes[node?.mesh ?? -1]?.primitives[0]?.indices ?? -1;

    expect((gltf.accessors[indices]?.count ?? 0) / 3).toBe(
      FLOAT_CHIP_TRIANGLES,
    );
  });
});
