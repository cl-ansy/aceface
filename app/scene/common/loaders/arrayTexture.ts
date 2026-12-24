import type { CompressedArrayTexture, CompressedTexture } from "three";
import type { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

import type { AssetPath } from "@/scene/common/loaders/loadingProgress";
import { recordLoadedBytes } from "@/scene/common/loaders/loadingProgress";

function isArrayTexture(
  texture: CompressedTexture,
): texture is CompressedArrayTexture {
  return "isCompressedArrayTexture" in texture;
}

export async function loadArrayTexture(
  loader: KTX2Loader,
  path: AssetPath,
): Promise<CompressedArrayTexture> {
  const texture = await loader.loadAsync(path, ({ loaded }) => {
    recordLoadedBytes(path, loaded);
  });
  if (!isArrayTexture(texture)) {
    throw new TypeError(`${path} has one layer, not an array of them`);
  }
  return texture;
}
