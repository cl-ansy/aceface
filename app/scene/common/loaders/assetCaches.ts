import { useLoader } from "@react-three/fiber";
import { clear } from "suspend-react";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { resetKtx2Loader } from "@/scene/common/loaders/ktx2Loader";
import {
  ASSET_BYTES,
  resetLoadedBytes,
} from "@/scene/common/loaders/loadingProgress";
import { LOW_MODEL_PATHS } from "@/scene/lobby/lobbyModels";
import { hasLobbyAtom } from "@/state/lobby";
import { atomStore } from "@/state/store";

/** Clears every table's files, but not the low tables, which the lobby behind the table still draws. */
function clearTables(): void {
  const lowTables: ReadonlyArray<string> = Object.values(LOW_MODEL_PATHS);
  for (const path of Object.keys(ASSET_BYTES)) {
    if (!lowTables.includes(path)) {
      useLoader.clear(GLTFLoader, path);
      clear([path]);
    }
  }
}

// suspend-react keeps a failed load's error and throws it on every render
// after, and the KTX2 loader keeps a failed transcoder fetch, so a retry has
// to drop both before it renders again. useLoader keeps its loads in
// suspend-react too. A model loads without its textures when the transcoder
// didn't, so then the low tables need loading again as well.
export function clearAssetCaches(): void {
  const hadNoTranscoder = resetKtx2Loader();
  if (atomStore.get(hasLobbyAtom) && !hadNoTranscoder) {
    clearTables();
  } else {
    clear();
  }
  resetLoadedBytes();
}
