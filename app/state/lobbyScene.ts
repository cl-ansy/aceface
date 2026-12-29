import { atom } from "jotai";
import { selectAtom } from "jotai/utils";

import { tablePlace } from "@/lib/lobby";
import type { Placement } from "@/lib/table";
import { hasLobbyAtom, lobbyStoppedAtom, lobbyViewAtom } from "@/state/lobby";
import { currentTableAtom } from "@/state/table";

import { gameAt, parseLobbyTable } from "../../apiContract.ts";
import type { GameName, LobbyTableView } from "../../apiContract.ts";

/** Whether the lobby can't be drawn, for want of WebGL or of its files. */
export const hasLobbySceneFailedAtom = atom(false);

/** Where the camera has come to rest. */
export type Landing = {
  /** Null for the lobby. */
  readonly table: string | null;
  /** Whether it glided there, so it stands at the table's start view. */
  readonly hasGlided: boolean;
};

/** Null while the camera is on its way. */
export const landingAtom = atom<Landing | null>(null);

/** The table whose full model is on the GPU, or null. */
export const warmTableAtom = atom<string | null>(null);

/** The tables the lobby lists that have a place in it. One with none is only in the list. */
export const placedTablesAtom = atom((get) =>
  (get(lobbyViewAtom)?.tables ?? []).flatMap((table) => {
    const game = parseLobbyTable(table.name)?.game;
    const place = tablePlace(table.name);
    return game === undefined || place === undefined
      ? []
      : [{ table, game, place }];
  }),
);

/** Where the open table stands in the lobby that's drawn round it, or null in the lobby and at a table on a floor of its own. */
export const openPlaceAtom = atom((get) => {
  const table = get(currentTableAtom);
  return table === null || !get(hasLobbyAtom) || get(hasLobbySceneFailedAtom)
    ? null
    : (tablePlace(table) ?? null);
});

type DrawnTable = {
  readonly name: string;
  readonly game: GameName;
  readonly place: Placement;
  /** Null for the open one, which isn't for picking. */
  readonly table: LobbyTableView | null;
};

/** What the lobby has standing in it. The open table keeps its place once the lobby doesn't list it, as when it has turned you away, and has it to itself, since another lobby's table can stand in the same corner. */
export const drawnTablesAtom = atom((get): ReadonlyArray<DrawnTable> => {
  const listed = get(placedTablesAtom).map(
    ({ table, game, place }): DrawnTable => ({
      name: table.name,
      game,
      place,
      table,
    }),
  );
  const name = get(currentTableAtom);
  const place = get(openPlaceAtom);
  if (name === null || place === null) {
    return listed;
  }
  const open = { name, game: gameAt(name), place, table: null };
  const corner = listed.findIndex(
    ({ place: { x, z } }) => x === place.x && z === place.z,
  );
  return corner === -1 ? [...listed, open] : listed.with(corner, open);
});

/** Where those stand, the same array until one comes or goes. */
export const tablePlacesAtom = selectAtom(
  drawnTablesAtom,
  (tables) => tables.map(({ place }) => place),
  (before, after) =>
    before.length === after.length &&
    before.every((place, index) => place === after[index]),
);

/** What the lamps hang over, the same array until a table comes or goes, since a new one draws the scene again. */
export const litTablesAtom = selectAtom(
  drawnTablesAtom,
  (tables) => tables.map(({ game, place }) => ({ game, place })),
  (before, after) =>
    before.length === after.length &&
    before.every(
      ({ game, place }, index) =>
        game === after[index]?.game && place === after[index].place,
    ),
);

/** Whether the camera is where the page is, in the lobby or at the open table. */
export const isLandedAtom = atom((get) => {
  const landing = get(landingAtom);
  return landing !== null && landing.table === get(currentTableAtom);
});

/** Whether the open table is drawn in full, in place of the low one the lobby has. */
export const isTableShownAtom = atom(
  (get) =>
    get(openPlaceAtom) === null ||
    (get(isLandedAtom) && get(warmTableAtom) === get(currentTableAtom)),
);

/** Whether you've opened or closed the list of tables since you came to the lobby, or null to leave it as it starts. */
export const listChoiceAtom = atom<boolean | null>(null);

/** Folded while there's a lobby to look at, the time it takes to load included, so it never closes under a thumb. */
export const isListOpenAtom = atom(
  (get) => get(listChoiceAtom) ?? get(hasLobbySceneFailedAtom),
);

/** Whether the tables have labels over them. The open list has the same keys. */
export const hasLabelsAtom = atom(
  (get) =>
    get(currentTableAtom) === null &&
    get(isLandedAtom) &&
    !get(isListOpenAtom) &&
    get(lobbyStoppedAtom) === null,
);

export const hoveredTableAtom = atom<string | null>(null);
export const focusedTableAtom = atom<string | null>(null);

/** The labels and the rows take each other's place, and neither is told that the pointer has left it. */
export const toggleListAtom = atom(null, (get, set) => {
  set(listChoiceAtom, !get(isListOpenAtom));
  set(hoveredTableAtom, null);
  set(focusedTableAtom, null);
});

/** The table that's pointed at or has the focus, or the one you've picked until it's drawn in full. */
export const pointedTableAtom = atom((get) => {
  const picked = get(currentTableAtom);
  if (picked !== null) {
    return get(isTableShownAtom) ? null : picked;
  }
  return get(hoveredTableAtom) ?? get(focusedTableAtom);
});
