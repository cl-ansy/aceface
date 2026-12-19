import { describe, expect, it } from "vitest";
import { z } from "zod";

import glbDataUrl from "/public/assets/models/Blackjack.glb?inline";
import { TABLE_MODEL_MESHES } from "@/scene/common/meshes/gltf/tableModel";

// GLB layout: a 12-byte header starting with the magic, then the JSON chunk's
// length and type, then the JSON itself (glTF 2.0 spec, section 4.4).
const GLB_MAGIC = 0x46_54_6c_67; // "glTF"
const JSON_CHUNK_TYPE = 0x4e_4f_53_4a; // "JSON"
const JSON_CHUNK_LENGTH_OFFSET = 12;
const JSON_CHUNK_TYPE_OFFSET = 16;
const JSON_CHUNK_DATA_OFFSET = 20;

const gltfJsonSchema = z.object({
  nodes: z.array(z.object({ name: z.string(), mesh: z.number().optional() })),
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

describe("Blackjack.glb", () => {
  it("has a mesh node for exactly the meshes the scene uses", () => {
    const meshNodes = readGltfJson(glbDataUrl)
      .nodes.filter((node) => node.mesh !== undefined)
      .map((node) => node.name);

    expect(meshNodes.toSorted()).toEqual([...TABLE_MODEL_MESHES].toSorted());
  });
});
