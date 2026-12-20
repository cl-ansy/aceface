import type { CompressedArrayTexture, CompressedTexture } from "three";
import type { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

function isArrayTexture(
  texture: CompressedTexture,
): texture is CompressedArrayTexture {
  return "isCompressedArrayTexture" in texture;
}

export async function loadArrayTexture(
  loader: KTX2Loader,
  path: string,
): Promise<CompressedArrayTexture> {
  // A load reports its start to three's DefaultLoadingManager, and
  // LoadingProgress sets state when it hears one. Starting on a microtask
  // keeps that setState out of the suspending component's render.
  await Promise.resolve();
  const texture = await loader.loadAsync(path);
  if (!isArrayTexture(texture)) {
    throw new TypeError(`${path} has one layer, not an array of them`);
  }
  return texture;
}
