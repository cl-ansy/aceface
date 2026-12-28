import { z } from "zod";

// GLB layout: a 12-byte header starting with the magic, then the JSON chunk's
// length and type and the JSON itself (glTF 2.0 spec, section 4.4).
const GLB_MAGIC = 0x46_54_6c_67; // "glTF"
const JSON_CHUNK_TYPE = 0x4e_4f_53_4a; // "JSON"
const JSON_CHUNK_LENGTH_OFFSET = 12;
const JSON_CHUNK_TYPE_OFFSET = 16;
const JSON_CHUNK_DATA_OFFSET = 20;

function glbBytes(dataUrl: string): Uint8Array {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  // A loop, since Uint8Array.from takes most of a second over a model's 12 MB.
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** What `schema` reads of a GLB's JSON chunk, from its data URL. For tests. */
export function readGlbJson<Schema extends z.ZodType>(
  dataUrl: string,
  schema: Schema,
): z.infer<Schema> {
  const bytes = glbBytes(dataUrl);
  const view = new DataView(bytes.buffer);
  if (view.getUint32(0, true) !== GLB_MAGIC) {
    throw new Error("The model doesn't start with the GLB magic");
  }
  if (view.getUint32(JSON_CHUNK_TYPE_OFFSET, true) !== JSON_CHUNK_TYPE) {
    throw new Error("The model's first chunk isn't JSON");
  }
  const end =
    JSON_CHUNK_DATA_OFFSET + view.getUint32(JSON_CHUNK_LENGTH_OFFSET, true);
  return schema.parse(
    JSON.parse(
      new TextDecoder().decode(bytes.subarray(JSON_CHUNK_DATA_OFFSET, end)),
    ),
  );
}

const gltfJsonSchema = z.object({
  nodes: z.array(
    z.object({
      name: z.string(),
      mesh: z.number().optional(),
    }),
  ),
  meshes: z.array(
    z.object({
      primitives: z.array(
        z.object({
          targets: z.array(z.object({ POSITION: z.number() })).optional(),
          material: z.number().optional(),
        }),
      ),
    }),
  ),
  materials: z.array(
    z.object({
      name: z.string(),
    }),
  ),
});
type GltfJson = z.infer<typeof gltfJsonSchema>;

/** The parts of a GLB's JSON chunk its nodes and materials are read from. For tests. */
export function readGltfJson(dataUrl: string): GltfJson {
  return readGlbJson(dataUrl, gltfJsonSchema);
}
