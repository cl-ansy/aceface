import { Suspense } from "react";
import { useAtomValue } from "jotai";

import { LOBBY_LOOK } from "@/lib/lobby";
import RackFloat from "@/scene/blackjack/pieces/RackFloat";
import LoadingProgress from "@/scene/common/loaders/LoadingProgress";
import Stools from "@/scene/common/meshes/Stools";
import TableMesh from "@/scene/common/meshes/TableMesh";
import AssetErrorBoundary from "@/scene/common/scenes/AssetErrorBoundary";
import { lampLightAtom } from "@/scene/dev/lamp/lampAtoms";
import { LampCamera } from "@/scene/dev/lamp/LampCamera";
import { LampLighting } from "@/scene/dev/lamp/LampLighting";
import { LampPlayer } from "@/scene/dev/lamp/LampPlayer";
import { LightTimer } from "@/scene/dev/lamp/LightTimer";
import Stats from "@/scene/dev/Stats";
import { statsAtom } from "@/scene/dev/statsAtom";

const DARK = "#000000";
/** About the average of the pale wool in aceface-assets' `experiments/lobby.py`. */
const BAY_COLOR = "#7a7267";
const BAY_ROUGHNESS = 0.95;

/** Stands in for the bay's carpet. Past it there's nothing. */
function Bay() {
  const { width, depth } = LOBBY_LOOK.bay;
  return (
    <mesh rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[width, depth]} />
      <meshStandardMaterial color={BAY_COLOR} roughness={BAY_ROUGHNESS} />
    </mesh>
  );
}

/** The blackjack table as the lamp's renders have it, under the light picked in the panel. */
export function LampScene() {
  const light = useAtomValue(lampLightAtom);
  const isStatsOn = useAtomValue(statsAtom);
  const isToday = light === "today";
  return (
    <>
      <color attach="background" args={[DARK]} />
      <LampCamera />
      <LampLighting light={light} />
      <Bay />
      <AssetErrorBoundary>
        <Suspense fallback={<LoadingProgress />}>
          <TableMesh />
          <Stools />
          <RackFloat isGlowing={isToday} />
          <LampPlayer isGlowing={isToday} isMatte={!isToday} />
          <LightTimer light={light} />
        </Suspense>
      </AssetErrorBoundary>
      {isStatsOn && <Stats />}
    </>
  );
}
