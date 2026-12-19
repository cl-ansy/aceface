import { clear } from "suspend-react";
import { useLoader } from "@react-three/fiber";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { resetKtx2Loader } from "@/scene/common/loaders/ktx2Loader";
import { TABLE_MODEL_PATH } from "@/scene/common/meshes/gltf/tableModel";

export const CARD_TEXTURES_KEY = "card-textures";

// suspend-react keeps a failed load's error and throws it on every render
// after, and the KTX2 loader keeps a failed transcoder fetch, so a retry has
// to drop both before it renders again.
export function clearAssetCaches(): void {
  resetKtx2Loader();
  clear([CARD_TEXTURES_KEY]);
  useLoader.clear(GLTFLoader, TABLE_MODEL_PATH);
}
