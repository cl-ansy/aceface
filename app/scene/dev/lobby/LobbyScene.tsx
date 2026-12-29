import {
  Fragment,
  Suspense,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
} from "react";
import type { WebGLRenderer } from "three";
import { useThree } from "@react-three/fiber";
import { useAtomValue, useSetAtom } from "jotai";

import type { Placement } from "@/lib/table";
import TableCamera from "@/scene/common/cameras/TableCamera";
import {
  EdgeLighting,
  LAMP_INTENSITY,
  TableLamp,
} from "@/scene/common/lighting/TableLighting";
import LoadingProgress from "@/scene/common/loaders/LoadingProgress";
import { ROOM_COLOR } from "@/scene/common/meshes/Floor";
import AssetErrorBoundary from "@/scene/common/scenes/AssetErrorBoundary";
import { CameraRig } from "@/scene/dev/lobby/CameraRig";
import { gpuDone, nextRender } from "@/scene/dev/lobby/frames";
import { FullTable } from "@/scene/dev/lobby/FullTable";
import {
  atTableAtom,
  comparedGameAtom,
  firstFrameAtom,
  hasLandedAtom,
  isFullShownAtom,
  lowKindAtom,
  stageAtom,
  tablesAtom,
} from "@/scene/dev/lobby/lobbyAtoms";
import { networkBytes } from "@/scene/dev/lobby/readings";
import { SwapTimer } from "@/scene/dev/lobby/SwapTimer";
import { TableRow } from "@/scene/dev/lobby/TableRow";
import Stats from "@/scene/dev/Stats";
import { statsAtom } from "@/scene/dev/statsAtom";
import { Lobby } from "@/scene/lobby/Lobby";
import { isLit } from "@/scene/lobby/lobbyModels";
import { LowTable } from "@/scene/lobby/LowTable";
import { Placed, PlacedAtOrigin } from "@/scene/lobby/Placed";
import { atomStore } from "@/state/store";

/** Past the far end of the lobby from full zoom, and of a row of tables. */
const FAR = 400;
const DARK = 0;
const LOBBY_ORIGIN: Placement = { x: 0, z: 0, rotationY: 0 };

/** The low tables, and the lamp each needs when its kind has no light of its own. The one you're at has the live lamp instead. */
function LowTables() {
  const tables = useAtomValue(tablesAtom);
  const at = useAtomValue(atTableAtom);
  const isFullShown = useAtomValue(isFullShownAtom);
  // The last kind stays up while the next one loads.
  const kind = useDeferredValue(useAtomValue(lowKindAtom));
  return tables.map((table) => (
    <Placed key={table.name} place={table.place}>
      <LowTable
        game={table.game}
        kind={kind}
        isReplaced={table === at && isFullShown}
      />
      {isLit(kind) && (
        <TableLamp
          intensity={table === at ? DARK : LAMP_INTENSITY}
          castShadow={false}
        />
      )}
    </Placed>
  ));
}

function drawShadows(gl: WebGLRenderer, isOn: boolean): void {
  gl.shadowMap.autoUpdate = isOn;
}

/**
 * The lamp at the table you're at, which is at the origin. In the lobby it's
 * dark, not gone, since a light more or less recompiles every lit shader, and
 * its shadow map is left as it was.
 */
function LiveLamp() {
  const gl = useThree((state) => state.gl);
  const isLitUp = useAtomValue(atTableAtom) !== null;
  useLayoutEffect(() => {
    drawShadows(gl, isLitUp);
    return () => drawShadows(gl, true);
  }, [gl, isLitUp]);
  return <TableLamp intensity={isLitUp ? LAMP_INTENSITY : DARK} castShadow />;
}

/** Reads the time once the lobby and its low tables are drawn. It mounts with them. */
function FirstFrameReader() {
  const gl = useThree((state) => state.gl);

  useEffect(() => {
    async function read(): Promise<void> {
      await nextRender();
      await gpuDone(gl);
      const ms = performance.now();
      atomStore.set(
        firstFrameAtom,
        (first) => first ?? { ms, ...networkBytes(ms) },
      );
    }
    void read();
  }, [gl]);

  return null;
}

/** Hands the renderer to the panel. */
function StageReader() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const setStage = useSetAtom(stageAtom);

  useEffect(() => {
    setStage({ gl, scene });
    return () => setStage(null);
  }, [gl, scene, setStage]);

  return null;
}

/** The lobby turned round the table you're at, so every table is lit and seen as it is in its game. */
function LobbyAndTable() {
  const tables = useAtomValue(tablesAtom);
  const at = useAtomValue(atTableAtom);
  const isAtTable = useAtomValue(hasLandedAtom);
  return (
    <>
      <EdgeLighting />
      <LiveLamp />
      <PlacedAtOrigin place={at?.place ?? LOBBY_ORIGIN}>
        <TableCamera far={FAR} />
        <CameraRig />
        <Suspense fallback={<LoadingProgress />}>
          <Lobby
            places={tables.map(({ place }) => place)}
            isAtTable={isAtTable}
          />
          <LowTables />
          <FirstFrameReader />
        </Suspense>
      </PlacedAtOrigin>
      {at !== null && (
        <Fragment key={at.name}>
          <Suspense fallback={null}>
            <FullTable game={at.game} />
          </Suspense>
          <SwapTimer table={at.name} />
        </Fragment>
      )}
    </>
  );
}

export function LobbyScene() {
  const comparedGame = useAtomValue(comparedGameAtom);
  const isStatsOn = useAtomValue(statsAtom);
  return (
    <>
      <color attach="background" args={[ROOM_COLOR]} />
      <StageReader />
      <AssetErrorBoundary>
        {comparedGame === null ? (
          <LobbyAndTable />
        ) : (
          <>
            <TableCamera far={FAR} />
            <Suspense key={comparedGame} fallback={null}>
              <TableRow game={comparedGame} />
            </Suspense>
          </>
        )}
      </AssetErrorBoundary>
      {isStatsOn && <Stats />}
    </>
  );
}
