import { Suspense, useLayoutEffect, useMemo } from "react";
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
import { LobbyCamera } from "@/scene/lobby/LobbyCamera";
import { LobbyHall } from "@/scene/lobby/LobbyHall";
import { LOW_MODEL_PATHS } from "@/scene/lobby/lobbyModels";
import { LowTable } from "@/scene/lobby/LowTable";
import { PickableTable } from "@/scene/lobby/PickableTable";
import { LOBBY_ORIGIN, Placed, PlacedAtOrigin } from "@/scene/lobby/Placed";
import { ui } from "@/scene/ui";
import {
  isTableShownAtom,
  openPlaceAtom,
  placedTablesAtom,
  pointedTableAtom,
  tablePlacesAtom,
} from "@/state/lobbyScene";
import { currentTableAtom } from "@/state/table";

import { GAME_NAMES } from "../../../apiContract.ts";
import type { GameName } from "../../../apiContract.ts";

const LOBBY_ASSETS: ReadonlyArray<AssetPath> = GAME_NAMES.map(
  (game) => LOW_MODEL_PATHS[game],
);
const DARK = 0;

/** A game's low tables, all drawn from its one file. It loads with the lobby whatever the server lists, or the lobby would go again once a table comes. */
function LowTables({ game }: { readonly game: GameName }) {
  const nodes = useModelNodes(LOW_MODEL_PATHS[game]);
  const tables = useAtomValue(placedTablesAtom);
  const openPlace = useAtomValue(openPlaceAtom);
  const isTableShown = useAtomValue(isTableShownAtom);
  const pointedTable = useAtomValue(pointedTableAtom);
  const ofGame = tables.filter((placed) => placed.game === game);
  return ofGame.map(({ table, place }) => (
    <Placed key={table.name} place={place}>
      <PickableTable table={table}>
        <LowTable
          game={game}
          nodes={nodes}
          isEdgeLit={table.name === pointedTable}
          // By its corner, since the lobby can change under a table that's open.
          isReplaced={
            place.x === openPlace?.x && place.z === openPlace.z && isTableShown
          }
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

/**
 * The 3D lobby, turned round the table that's open so that every table is at
 * the origin, as it's laid out, lit and played. It outlives them. A table with
 * no place in it has a floor of its own, and hides it.
 */
export default function LobbyScene() {
  const isInLobby = useAtomValue(currentTableAtom) === null;
  const openPlace = useAtomValue(openPlaceAtom);
  const isElsewhere = openPlace === null && !isInLobby;
  const places = useAtomValue(tablePlacesAtom);
  const setPageAssets = useSetAtom(pageAssetsAtom);
  const getThree = useThree((state) => state.get);
  // The same one each time, or the HUD builds the table's bar again and loses its bet.
  const labels = useMemo(() => <TableLabels getThree={getThree} />, [getThree]);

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
      {/* Outside the Suspense, so there's a lobby to see while its tables load. */}
      <group visible={!isElsewhere}>
        <PlacedAtOrigin place={openPlace ?? LOBBY_ORIGIN}>
          <LobbyHall places={places} />
        </PlacedAtOrigin>
      </group>
      <Suspense fallback={isInLobby ? <LoadingProgress what="lobby" /> : null}>
        <group visible={!isElsewhere}>
          <PlacedAtOrigin place={openPlace ?? LOBBY_ORIGIN}>
            {GAME_NAMES.map((game) => (
              <LowTables key={game} game={game} />
            ))}
          </PlacedAtOrigin>
        </group>
        <ui.In>{labels}</ui.In>
      </Suspense>
    </>
  );
}
