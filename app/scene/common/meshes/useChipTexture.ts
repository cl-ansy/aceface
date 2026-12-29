import { useEffect } from "react";
import type { CompressedArrayTexture } from "three";
import { useThree } from "@react-three/fiber";
import { suspend } from "suspend-react";

import { loadArrayTexture } from "@/scene/common/loaders/arrayTexture";
import { CHIP_TEXTURE_KEY } from "@/scene/common/loaders/assetCaches";
import { getKtx2Loader } from "@/scene/common/loaders/ktx2Loader";
import { CHIP_TEXTURE_PATH } from "@/scene/common/meshes/chipModel";

/** Every value's body colour, loaded once for the chip layer and the rack. */
export function useChipTexture(): CompressedArrayTexture {
  const gl = useThree((state) => state.gl);
  const texture = suspend(
    () => loadArrayTexture(getKtx2Loader(gl), CHIP_TEXTURE_PATH),
    [CHIP_TEXTURE_KEY],
  );
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}
