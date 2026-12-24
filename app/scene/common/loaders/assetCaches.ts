import { clear } from "suspend-react";
import { useLoader } from "@react-three/fiber";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { resetKtx2Loader } from "@/scene/common/loaders/ktx2Loader";
import { resetLoadedBytes } from "@/scene/common/loaders/loadingProgress";
import { TABLE_MODEL_PATH } from "@/scene/common/meshes/gltf/tableModel";

export const CARD_TEXTURE_KEY = "card-texture";
export const CHIP_TEXTURE_KEY = "chip-texture";

// suspend-react keeps a failed load's error and throws it on every render
// after, and the KTX2 loader keeps a failed transcoder fetch, so a retry has
// to drop both before it renders again.
export function clearAssetCaches(): void {
  resetKtx2Loader();
  clear([CARD_TEXTURE_KEY]);
  clear([CHIP_TEXTURE_KEY]);
  useLoader.clear(GLTFLoader, TABLE_MODEL_PATH);
  resetLoadedBytes();
}
