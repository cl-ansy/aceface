import { Fragment, Suspense, useEffect } from "react";
import type { ReactNode } from "react";
import { useThree } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import { useAtomValue, useSetAtom } from "jotai";

import type { Placement } from "@/lib/table";
import TableCamera from "@/scene/common/cameras/TableCamera";
import { LampLighting } from "@/scene/common/lighting/LampLighting";
import LoadingProgress from "@/scene/common/loaders/LoadingProgress";
import { useModelNodes } from "@/scene/common/meshes/gltf/useModelNodes";
import { Room } from "@/scene/common/room/Room";
import AssetErrorBoundary from "@/scene/common/scenes/AssetErrorBoundary";
import { CameraRig } from "@/scene/dev/lobby/CameraRig";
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
import { gpuDone, nextRender } from "@/scene/lobby/frames";
import { LOW_MODEL_PATHS } from "@/scene/lobby/lobbyModels";
import { LowTable } from "@/scene/lobby/LowTable";
import { Placed, PlacedAtOrigin } from "@/scene/lobby/Placed";
import { atomStore } from "@/state/store";

import { GAME_NAMES } from "../../../../apiContract.ts";
import type { GameName } from "../../../../apiContract.ts";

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
  const ofGame = tables.filter((table) => table.game === game);
  return ofGame.map((table) => (
    <Placed key={table.name} place={table.place}>
      <PointedAt table={table}>
        <LowTable
          game={game}
          nodes={nodes}
          isEdgeLit={table === edgeLitTable}
          isReplaced={table === at && isFullShown}
        />
      </PointedAt>
    </Placed>
  ));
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
  return (
    <>
      <LampLighting isLit={at !== null} />
      <PlacedAtOrigin place={at?.place ?? LOBBY_ORIGIN}>
        <TableCamera />
        <CameraRig />
        <Suspense fallback={<LoadingProgress />}>
          <Room tables={tables} />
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
      <StageReader />
      <AssetErrorBoundary>
        <LobbyAndTable />
      </AssetErrorBoundary>
      {isStatsOn && <Stats />}
    </>
  );
}
