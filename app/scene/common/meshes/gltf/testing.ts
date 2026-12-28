import { Matrix4, Vector3 } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { z } from "zod";

// GLB layout: a 12-byte header starting with the magic, then the JSON chunk's
// length and type and the JSON itself, then the same for the binary chunk
// (glTF 2.0 spec, section 4.4).
const GLB_MAGIC = 0x46_54_6c_67; // "glTF"
const JSON_CHUNK_TYPE = 0x4e_4f_53_4a; // "JSON"
const JSON_CHUNK_LENGTH_OFFSET = 12;
const JSON_CHUNK_TYPE_OFFSET = 16;
const JSON_CHUNK_DATA_OFFSET = 20;
const CHUNK_HEADER_BYTES = 8;

// meshopt stores positions as normalized int16, dequantized by the node's
// scale and translation (glTF 2.0 spec, section 3.11).
export const INT16_MAX = 32_767;
const INT16_BYTES = 2;
const INT16 = 5122;
const INDEX_BYTES: Readonly<Record<number, 2 | 4>> = { 5123: 2, 5125: 4 };

const vector = z.tuple([z.number(), z.number(), z.number()]);
const geometrySchema = z.object({
  nodes: z.array(
    z.object({
      name: z.string(),
      mesh: z.number().optional(),
      scale: vector.default([1, 1, 1]),
      translation: vector.default([0, 0, 0]),
    }),
  ),
  meshes: z.array(
    z.object({
      primitives: z.array(
        z.object({
          attributes: z.object({ POSITION: z.number() }),
          indices: z.number(),
          material: z.number(),
        }),
      ),
    }),
  ),
  materials: z.array(z.object({ name: z.string() })),
  accessors: z.array(
    z.object({
      bufferView: z.number(),
      byteOffset: z.number().default(0),
      componentType: z.number(),
      count: z.number(),
    }),
  ),
  bufferViews: z.array(
    z.object({
      // An image's bytes aren't compressed again.
      extensions: z
        .object({
          EXT_meshopt_compression: z.object({
            byteOffset: z.number().default(0),
            byteLength: z.number(),
            byteStride: z.number(),
            count: z.number(),
            mode: z.string(),
            filter: z.string().optional(),
          }),
        })
        .optional(),
    }),
  ),
});

function glbBytes(dataUrl: string): Uint8Array {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  // A loop, since Uint8Array.from takes most of a second over a model's 12 MB.
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function splitGlb(dataUrl: string): {
  readonly json: unknown;
  readonly binary: Uint8Array;
} {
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
  return {
    json: JSON.parse(
      new TextDecoder().decode(bytes.subarray(JSON_CHUNK_DATA_OFFSET, end)),
    ),
    binary: bytes.subarray(end + CHUNK_HEADER_BYTES),
  };
}

/** What `schema` reads of a GLB's JSON chunk, from its data URL. For tests. */
export function readGlbJson<Schema extends z.ZodType>(
  dataUrl: string,
  schema: Schema,
): z.infer<Schema> {
  return schema.parse(splitGlb(dataUrl).json);
}

// Scene units are about a decimetre, so thousandths are tenths of a
// millimetre, fine enough for the chip's 3.5 mm.
const THOUSANDTHS = 1000;

export function toTenthMillimetre(size: number): number {
  return Math.round(size * THOUSANDTHS) / THOUSANDTHS;
}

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
  materials: z.array(
    z.object({
      name: z.string(),
      alphaMode: z.string().default("OPAQUE"),
      extensions: z.record(z.string(), z.unknown()).default({}),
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
export type GltfJson = z.infer<typeof gltfJsonSchema>;

/** The parts of a GLB's JSON chunk its nodes, sizes and materials are read from. For tests. */
export function readGltfJson(dataUrl: string): GltfJson {
  return readGlbJson(dataUrl, gltfJsonSchema);
}

type GltfPrimitive = GltfJson["meshes"][number]["primitives"][number];

/** A mesh's size across all its primitives, with its node's scale: of its positions, or of what another accessor of theirs holds. */
export function meshSize(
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
    throw new Error(`The model has no bounded mesh named ${name}`);
  }
  const scale = node.scale ?? [1, 1, 1];
  return [0, 1, 2].map((axis) => {
    const ends = positions.map((position) => {
      if (!position?.min || !position.max) {
        throw new Error(`${name} has a primitive with no bounds`);
      }
      const divisor =
        position.normalized && position.componentType === INT16 ? INT16_MAX : 1;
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

/** One of a mesh's primitives, its points where its node puts them. */
export type ModelPart = {
  readonly material: string;
  readonly points: ReadonlyArray<Vector3>;
  readonly triangles: ReadonlyArray<readonly [Vector3, Vector3, Vector3]>;
};

/** The named mesh's real geometry, decoded from the GLB as the scene loads it. For tests. */
export async function readModelParts(
  dataUrl: string,
  name: string,
): Promise<ReadonlyArray<ModelPart>> {
  await MeshoptDecoder.ready;
  const { json, binary } = splitGlb(dataUrl);
  const gltf = geometrySchema.parse(json);
  const node = gltf.nodes.find((each) => each.name === name);
  const mesh = gltf.meshes[node?.mesh ?? -1];
  if (node === undefined || mesh === undefined) {
    throw new Error(`The model has no mesh named ${name}`);
  }
  const place = new Matrix4()
    .makeTranslation(...node.translation)
    .scale(new Vector3(...node.scale));

  function decoded(index: number) {
    const accessor = gltf.accessors[index];
    const view =
      gltf.bufferViews[accessor?.bufferView ?? -1]?.extensions
        ?.EXT_meshopt_compression;
    if (accessor === undefined || view === undefined) {
      throw new Error(`${name} has no accessor ${index}`);
    }
    const target = new Uint8Array(view.count * view.byteStride);
    MeshoptDecoder.decodeGltfBuffer(
      target,
      view.count,
      view.byteStride,
      binary.subarray(view.byteOffset, view.byteOffset + view.byteLength),
      view.mode,
      view.filter,
    );
    return {
      ...accessor,
      stride: view.byteStride,
      data: new DataView(target.buffer),
    };
  }

  return mesh.primitives.map((primitive) => {
    const positions = decoded(primitive.attributes.POSITION);
    const indices = decoded(primitive.indices);
    const indexBytes = INDEX_BYTES[indices.componentType];
    if (positions.componentType !== INT16 || indexBytes === undefined) {
      throw new Error(`${name} isn't quantized as meshopt leaves it`);
    }
    const points = Array.from({ length: positions.count }, (_, index) => {
      const at = positions.byteOffset + index * positions.stride;
      const [x = 0, y = 0, z = 0] = [0, 1, 2].map(
        (axis) =>
          positions.data.getInt16(at + axis * INT16_BYTES, true) / INT16_MAX,
      );
      return new Vector3(x, y, z).applyMatrix4(place);
    });
    const corner = (index: number): Vector3 => {
      const at = indices.byteOffset + index * indexBytes;
      const point =
        points[
          indexBytes === INT16_BYTES
            ? indices.data.getUint16(at, true)
            : indices.data.getUint32(at, true)
        ];
      if (point === undefined) {
        throw new Error(`${name} has a triangle with no such point`);
      }
      return point;
    };
    return {
      material: gltf.materials[primitive.material]?.name ?? "",
      points,
      triangles: Array.from({ length: indices.count / 3 }, (_, index) => [
        corner(index * 3),
        corner(index * 3 + 1),
        corner(index * 3 + 2),
      ]),
    };
  });
}
