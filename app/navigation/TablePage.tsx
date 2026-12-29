import { Suspense, useEffect } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import { orLoadFailed } from "@/components/LoadFailed";
import { LOBBY_LOOK } from "@/lib/lobby";
import { openTableAtom } from "@/navigation/openTable";
import Canvas from "@/scene/Canvas";
import CanvasErrorBoundary from "@/scene/CanvasErrorBoundary";
import Reflections from "@/scene/common/lighting/Reflections";
import LoadingProgress from "@/scene/common/loaders/LoadingProgress";
import { scene } from "@/scene/ui";
import { hasLobbyAtom } from "@/state/lobby";
import { hasLobbySceneFailedAtom, openPlaceAtom } from "@/state/lobbyScene";

/** Says that the 3D lobby's chunk didn't load. Its list and its tables work without it. */
function LobbySceneMissing() {
  const setHasFailed = useSetAtom(hasLobbySceneFailedAtom);
  useEffect(() => setHasFailed(true), [setHasFailed]);
  return null;
}

/** A table in the lobby draws nothing before the 3D lobby is there to bring the camera. */
function LobbySceneLoading() {
  return useAtomValue(openPlaceAtom) !== null && <LoadingProgress />;
}

const LobbyScene = orLoadFailed(
  () => import("@/scene/lobby/LobbyScene"),
  LobbySceneMissing,
);

/**
 * The open table's HUD or the lobby's, over the one Canvas everything is drawn
 * in. The outer boundary catches what fails in the HUD. The inner one keeps the
 * HUD up when only the canvas fails, such as with no WebGL, and says nothing in
 * the lobby, whose list needs no canvas. One inside it lets the 3D lobby fail
 * without the tables, for good, since its files would fail again.
 */
export function TablePage() {
  const opened = useAtomValue(openTableAtom);
  const table = opened?.table ?? null;
  const hasLobby = useAtomValue(hasLobbyAtom);
  const hasSceneFailed = useAtomValue(hasLobbySceneFailedAtom);
  const isInLobby = opened !== null && table === null;
  const setHasSceneFailed = useSetAtom(hasLobbySceneFailedAtom);
  return (
    <CanvasErrorBoundary table={table}>
      {opened !== null && (
        // Keyed, or the last table would stay up while the next one's chunk loads.
        <Suspense key={opened.table ?? "lobby"} fallback={null}>
          <opened.Page />
        </Suspense>
      )}
      <CanvasErrorBoundary
        table={table}
        isSilent={table === null}
        onFailedChange={setHasSceneFailed}
      >
        <Canvas
          background={
            isInLobby && !hasSceneFailed ? LOBBY_LOOK.background : undefined
          }
        >
          <Reflections />
          {hasLobby && (
            <CanvasErrorBoundary
              table={null}
              isSilent
              onFailedChange={setHasSceneFailed}
            >
              <Suspense fallback={<LobbySceneLoading />}>
                <LobbyScene />
              </Suspense>
            </CanvasErrorBoundary>
          )}
          <scene.Out />
        </Canvas>
      </CanvasErrorBoundary>
    </CanvasErrorBoundary>
  );
}
