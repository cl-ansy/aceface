import { clear } from "suspend-react";

import { resetKtx2Loader } from "@/scene/common/loaders/ktx2Loader";
import { resetLoadedBytes } from "@/scene/common/loaders/loadingProgress";

export const CARD_TEXTURE_KEY = "card-texture";
export const CHIP_TEXTURE_KEY = "chip-texture";

// suspend-react keeps a failed load's error and throws it on every render
// after, and the KTX2 loader keeps a failed transcoder fetch, so a retry has
// to drop both before it renders again. useLoader keeps its loads in
// suspend-react too, so this clears every asset, whatever its key.
export function clearAssetCaches(): void {
  resetKtx2Loader();
  clear();
  resetLoadedBytes();
}
