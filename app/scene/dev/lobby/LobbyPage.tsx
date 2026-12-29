import { pageAssetsAtom } from "@/scene/common/loaders/loadingProgress";
import { lowKindAtom } from "@/scene/dev/lobby/lobbyAtoms";
import { LobbyPanel } from "@/scene/dev/lobby/LobbyPanel";
import { LobbyScene } from "@/scene/dev/lobby/LobbyScene";
import { LOBBY_MODEL_PATH, LOW_MODEL_PATHS } from "@/scene/lobby/lobbyModels";
import { scene, ui } from "@/scene/ui";
import { atomStore } from "@/state/store";

import { GAME_NAMES } from "../../../../apiContract.ts";

atomStore.set(pageAssetsAtom, [
  LOBBY_MODEL_PATH,
  ...GAME_NAMES.map(
    (game) => LOW_MODEL_PATHS[game][atomStore.get(lowKindAtom)],
  ),
]);

/** The lobby with its low-detail tables, to look at and to measure. It has no table to connect to. */
export default function LobbyPage() {
  return (
    <>
      <div
        className="pointer-events-none fixed inset-0 z-10 flex flex-col
          justify-end"
      >
        <ui.Out />
        <LobbyPanel />
      </div>
      <scene.In>
        <LobbyScene />
      </scene.In>
    </>
  );
}
