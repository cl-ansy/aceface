import { useLoader } from "@react-three/fiber";
import { clear } from "suspend-react";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { ASSET_PATHS } from "@/lib/assets";
import { resetKtx2Loader } from "@/scene/common/loaders/ktx2Loader";
import { resetLoadedBytes } from "@/scene/common/loaders/loadingProgress";
import { LOBBY_ASSETS } from "@/scene/lobby/lobbyModels";
import { hasLobbyAtom } from "@/state/lobby";
import { hasLobbySceneFailedAtom } from "@/state/lobbyScene";
import { atomStore } from "@/state/store";

/** Clears every table's files, but not the lobby's, which it still draws behind the table. */
function clearTables(): void {
  const lobbyFiles: ReadonlyArray<string> = LOBBY_ASSETS;
  for (const path of ASSET_PATHS) {
    if (!lobbyFiles.includes(path)) {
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
  const isLobbyDrawn =
    atomStore.get(hasLobbyAtom) && !atomStore.get(hasLobbySceneFailedAtom);
  if (isLobbyDrawn && !hadNoTranscoder) {
    clearTables();
  } else {
    clear();
  }
  resetLoadedBytes();
}
