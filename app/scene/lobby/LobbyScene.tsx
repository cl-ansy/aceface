import { Suspense, useLayoutEffect } from "react";
import type { WebGLRenderer } from "three";
import { useThree } from "@react-three/fiber";
import { useAtomValue, useSetAtom } from "jotai";

import {
  EdgeLighting,
  LAMP_INTENSITY,
  TableLamp,
} from "@/scene/common/lighting/TableLighting";
import LoadingProgress from "@/scene/common/loaders/LoadingProgress";
import { pageAssetsAtom } from "@/scene/common/loaders/loadingProgress";
import type { AssetPath } from "@/scene/common/loaders/loadingProgress";
import { useModelNodes } from "@/scene/common/meshes/gltf/useModelNodes";
import { TableLabels } from "@/lobby/TableLabels";
import { Lobby } from "@/scene/lobby/Lobby";
import { LobbyCamera } from "@/scene/lobby/LobbyCamera";
import { LOBBY_MODEL_PATH, LOW_MODEL_PATHS } from "@/scene/lobby/lobbyModels";
import type { LowKind } from "@/scene/lobby/lobbyModels";
import { LowTable } from "@/scene/lobby/LowTable";
import { PickableTable } from "@/scene/lobby/PickableTable";
import { LOBBY_ORIGIN, Placed, PlacedAtOrigin } from "@/scene/lobby/Placed";
import { ui } from "@/scene/ui";
import {
  isLandedAtom,
  isTableShownAtom,
  openPlaceAtom,
  placedTablesAtom,
} from "@/state/lobbyScene";
import { currentTableAtom } from "@/state/table";

import { GAME_NAMES } from "../../../apiContract.ts";
import type { GameName } from "../../../apiContract.ts";

const LOW_KIND: LowKind = "baked1024";
const LOBBY_ASSETS: ReadonlyArray<AssetPath> = [
  LOBBY_MODEL_PATH,
  ...GAME_NAMES.map((game) => LOW_MODEL_PATHS[game][LOW_KIND]),
];
const DARK = 0;

/** Loads a game's low table with the lobby, or the lobby would go again once the server lists one. */
function LowModel({ game }: { readonly game: GameName }) {
  useModelNodes(LOW_MODEL_PATHS[game][LOW_KIND]);
  return null;
}

/** Every table that has a place, all but the one that's drawn in full. */
function LowTables() {
  const tables = useAtomValue(placedTablesAtom);
  const openPlace = useAtomValue(openPlaceAtom);
  const isTableShown = useAtomValue(isTableShownAtom);
  return tables.map(({ table, game, place }) => (
    <Placed key={table.name} place={place}>
      <PickableTable table={table}>
        <LowTable
          game={game}
          kind={LOW_KIND}
          // By its place, since the lobby can change under a table that's open.
          isReplaced={place === openPlace && isTableShown}
        />
      </PickableTable>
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
  const isLit = useAtomValue(openPlaceAtom) !== null;
  useLayoutEffect(() => {
    drawShadows(gl, isLit);
    return () => drawShadows(gl, true);
  }, [gl, isLit]);
  return <TableLamp intensity={isLit ? LAMP_INTENSITY : DARK} castShadow />;
}

function LobbyModels() {
  const tables = useAtomValue(placedTablesAtom);
  const openPlace = useAtomValue(openPlaceAtom);
  const isLanded = useAtomValue(isLandedAtom);
  return (
    <PlacedAtOrigin place={openPlace ?? LOBBY_ORIGIN}>
      <Lobby
        places={tables.map(({ place }) => place)}
        isAtTable={openPlace !== null && isLanded}
      />
      {GAME_NAMES.map((game) => (
        <LowModel key={game} game={game} />
      ))}
      <LowTables />
    </PlacedAtOrigin>
  );
}

/**
 * The 3D lobby, turned round the table that's open so that every table is at
 * the origin, as it's laid out, lit and played. It outlives them. A table with
 * no place in it has a floor of its own, and hides it.
 */
export default function LobbyScene() {
  const isInLobby = useAtomValue(currentTableAtom) === null;
  const isElsewhere = useAtomValue(openPlaceAtom) === null && !isInLobby;
  const setPageAssets = useSetAtom(pageAssetsAtom);
  const getThree = useThree((state) => state.get);

  useLayoutEffect(() => {
    if (isInLobby) {
      setPageAssets(LOBBY_ASSETS);
    }
  }, [isInLobby, setPageAssets]);

  return (
    <>
      <LobbyCamera />
      {!isElsewhere && (
        <>
          <EdgeLighting />
          <LiveLamp />
        </>
      )}
      <Suspense fallback={isInLobby ? <LoadingProgress what="lobby" /> : null}>
        <group visible={!isElsewhere}>
          <LobbyModels />
        </group>
        <ui.In>
          <TableLabels getThree={getThree} />
        </ui.In>
      </Suspense>
    </>
  );
}
