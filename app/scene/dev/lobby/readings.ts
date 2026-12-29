import {
  RGB_ETC1_Format,
  RGB_ETC2_Format,
  RGB_PVRTC_4BPPV1_Format,
  RGB_S3TC_DXT1_Format,
  RGBA_ASTC_4x4_Format,
  RGBA_BPTC_Format,
  RGBA_ETC2_EAC_Format,
  RGBA_PVRTC_4BPPV1_Format,
  RGBA_S3TC_DXT1_Format,
  RGBA_S3TC_DXT5_Format,
  RGBAFormat,
} from "three";
import type { CompressedTexture, Object3D } from "three";

import type {
  FirstFrame,
  Stage,
  SwapReading,
} from "@/scene/dev/lobby/lobbyAtoms";
import { isMesh } from "@/scene/common/meshes/gltf/useModelNodes";

function isCompressedTexture(value: unknown): value is CompressedTexture {
  return (
    typeof value === "object" &&
    value !== null &&
    "isCompressedTexture" in value &&
    value.isCompressedTexture === true
  );
}

const MODEL_URL = "/assets/models/";
const BYTES_PER_MB = 1_000_000;

/** What KTX2Loader can transcode to. */
const FORMAT_NAMES: Readonly<Record<number, string>> = {
  [RGBA_ASTC_4x4_Format]: "ASTC 4x4",
  [RGBA_BPTC_Format]: "BC7",
  [RGBA_S3TC_DXT1_Format]: "BC1",
  [RGB_S3TC_DXT1_Format]: "BC1",
  [RGBA_S3TC_DXT5_Format]: "BC3",
  [RGB_ETC2_Format]: "ETC2 RGB",
  [RGBA_ETC2_EAC_Format]: "ETC2 RGBA",
  [RGB_ETC1_Format]: "ETC1",
  [RGB_PVRTC_4BPPV1_Format]: "PVRTC RGB",
  [RGBA_PVRTC_4BPPV1_Format]: "PVRTC RGBA",
  [RGBAFormat]: "uncompressed RGBA",
};

function inMb(bytes: number): string {
  return (bytes / BYTES_PER_MB).toFixed(2);
}

function transferred(entries: ReadonlyArray<PerformanceResourceTiming>) {
  return entries.reduce((total, { transferSize }) => total + transferSize, 0);
}

/** What came over the network until a time, headers included. */
export function networkBytes(until: number): {
  readonly modelBytes: number;
  readonly otherBytes: number;
} {
  const loads = [
    ...performance.getEntriesByType("navigation"),
    ...performance.getEntriesByType("resource"),
  ].filter(
    (entry): entry is PerformanceResourceTiming =>
      "transferSize" in entry &&
      "responseEnd" in entry &&
      Number(entry.responseEnd) <= until,
  );
  return {
    modelBytes: transferred(
      loads.filter(({ name }) => name.includes(MODEL_URL)),
    ),
    otherBytes: transferred(
      loads.filter(({ name }) => !name.includes(MODEL_URL)),
    ),
  };
}

/** The compressed textures an object's meshes draw, with those listed for shaders that take one of their own. */
export function objectTextures(root: Object3D): ReadonlySet<CompressedTexture> {
  const textures = new Set<CompressedTexture>();
  const add = (values: ReadonlyArray<unknown>) => {
    for (const value of values) {
      if (isCompressedTexture(value)) {
        textures.add(value);
      }
    }
  };
  root.traverse((object) => {
    if (isMesh(object)) {
      for (const material of [object.material].flat()) {
        add(Object.values(material));
      }
    }
    const { shaderTextures }: { shaderTextures?: unknown } = object.userData;
    if (Array.isArray(shaderTextures)) {
      add(shaderTextures);
    }
  });
  return textures;
}

function textureBytes(texture: CompressedTexture): number {
  return (texture.mipmaps ?? []).reduce(
    (total, { data }) => total + data.byteLength,
    0,
  );
}

function uploadedTextures({
  gl,
  scene,
}: Stage): ReadonlyArray<CompressedTexture> {
  return [...objectTextures(scene)].filter((texture) =>
    gl.properties.has(texture),
  );
}

function firstFrameText({ ms, modelBytes, otherBytes }: FirstFrame): string {
  return `Lobby drawn ${Math.round(ms)} ms after opening, with ${inMb(modelBytes)} MB of models and ${inMb(otherBytes)} MB of everything else downloaded`;
}

function swapText(reading: SwapReading): string {
  return `${reading.table} from ${reading.kind}: ${Math.round(reading.toShownMs)} ms from the tap to the full table, longest frame ${Math.round(reading.longestBeforeMs)} ms before the swap and ${Math.round(reading.longestAfterMs)} ms from it on`;
}

/** What the page can tell of its cost, to read here or paste elsewhere. */
export function readingsText(
  stage: Stage,
  first: FirstFrame | null,
  swaps: ReadonlyArray<SwapReading>,
): string {
  const { gl } = stage;
  const { geometries, textures } = gl.info.memory;
  const { width, height } = gl.domElement;
  const uploaded = uploadedTextures(stage);
  const mapBytes = uploaded.reduce(
    (total, texture) => total + textureBytes(texture),
    0,
  );
  const formats = new Set(
    uploaded.map(({ format }) => FORMAT_NAMES[format] ?? `format ${format}`),
  );
  return [
    first === null ? "Lobby not drawn yet" : firstFrameText(first),
    ...swaps.map(swapText),
    `Last frame: ${gl.info.render.triangles} triangles in ${gl.info.render.calls} draw calls`,
    `GPU memory: ${geometries} geometries, ${textures} textures, maps about ${inMb(mapBytes)} MB as ${[...formats].join(" and ")}`,
    `Canvas ${width} x ${height} px at dpr ${gl.getPixelRatio()}, device dpr ${window.devicePixelRatio}`,
    navigator.userAgent,
  ].join("\n");
}
