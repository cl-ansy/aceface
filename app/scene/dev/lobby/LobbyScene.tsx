import { Fragment, Suspense, useEffect, useLayoutEffect, useMemo } from "react";
import type { ReactNode } from "react";
import type { WebGLRenderer } from "three";
import { useThree } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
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
import { useModelNodes } from "@/scene/common/meshes/gltf/useModelNodes";
import AssetErrorBoundary from "@/scene/common/scenes/AssetErrorBoundary";
import { CameraRig } from "@/scene/dev/lobby/CameraRig";
import { gpuDone, nextRender } from "@/scene/dev/lobby/frames";
import { FullTable } from "@/scene/dev/lobby/FullTable";
import {
  atTableAtom,
  edgeLitTableAtom,
  firstFrameAtom,
  hoveredTableAtom,
  isFullShownAtom,
  stageAtom,
  tablesAtom,
} from "@/scene/dev/lobby/lobbyAtoms";
import type { LobbyTable } from "@/scene/dev/lobby/lobbyTables";
import { networkBytes } from "@/scene/dev/lobby/readings";
import { SwapTimer } from "@/scene/dev/lobby/SwapTimer";
import Stats from "@/scene/dev/Stats";
import { statsAtom } from "@/scene/dev/statsAtom";
import { LobbyHall } from "@/scene/lobby/LobbyHall";
import { LOW_MODEL_PATHS } from "@/scene/lobby/lobbyModels";
import { LowTable } from "@/scene/lobby/LowTable";
import { Placed, PlacedAtOrigin } from "@/scene/lobby/Placed";
import { lobbyLookAtom } from "@/state/lobbyScene";
import { atomStore } from "@/state/store";

import { GAME_NAMES } from "../../../../apiContract.ts";
import type { GameName } from "../../../../apiContract.ts";

/** Past the farthest table from full zoom. */
const FAR = 400;
const DARK = 0;
const LOBBY_ORIGIN: Placement = { x: 0, z: 0, rotationY: 0 };

/** A table the pointer lights in the lobby. A finger has no pointing, only picking. */
function PointedAt({
  table,
  children,
}: {
  readonly table: LobbyTable;
  readonly children: ReactNode;
}) {
  const isInLobby = useAtomValue(atTableAtom) === null;
  const setHovered = useSetAtom(hoveredTableAtom);
  if (!isInLobby) {
    return <group>{children}</group>;
  }
  return (
    <group
      onPointerOver={(event: ThreeEvent<PointerEvent>) => {
        // Not the ones behind it too.
        event.stopPropagation();
        if (event.pointerType !== "touch") {
          setHovered(table);
        }
      }}
      onPointerOut={() => setHovered(null)}
    >
      {children}
    </group>
  );
}

/** A game's low tables, all drawn from its one file. */
function LowTables({ game }: { readonly game: GameName }) {
  const nodes = useModelNodes(LOW_MODEL_PATHS[game]);
  const tables = useAtomValue(tablesAtom);
  const at = useAtomValue(atTableAtom);
  const edgeLitTable = useAtomValue(edgeLitTableAtom);
  const isFullShown = useAtomValue(isFullShownAtom);
  const look = useAtomValue(lobbyLookAtom);
  const ofGame = tables.filter((table) => table.game === game);
  return ofGame.map((table) => (
    <Placed key={table.name} place={table.place}>
      <PointedAt table={table}>
        <LowTable
          game={game}
          nodes={nodes}
          look={look}
          isEdgeLit={table === edgeLitTable}
          isReplaced={table === at && isFullShown}
        />
      </PointedAt>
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
  const at = useAtomValue(atTableAtom);
  const tables = useAtomValue(tablesAtom);
  const places = useMemo(() => tables.map(({ place }) => place), [tables]);
  const look = useAtomValue(lobbyLookAtom);
  return (
    <>
      <EdgeLighting />
      <LiveLamp />
      <PlacedAtOrigin place={at?.place ?? LOBBY_ORIGIN}>
        <TableCamera far={FAR} />
        <CameraRig />
        <LobbyHall look={look} places={places} />
        <Suspense fallback={<LoadingProgress />}>
          {GAME_NAMES.map((game) => (
            <LowTables key={game} game={game} />
          ))}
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
  const isStatsOn = useAtomValue(statsAtom);
  return (
    <>
      <color attach="background" args={[ROOM_COLOR]} />
      <StageReader />
      <AssetErrorBoundary>
        <LobbyAndTable />
      </AssetErrorBoundary>
      {isStatsOn && <Stats />}
    </>
  );
}
