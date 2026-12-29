import { atom } from "jotai";
import { selectAtom } from "jotai/utils";

import { LOBBY_LOOKS, tablePlace } from "@/lib/lobby";
import type { LobbyLook, LobbyLookName } from "@/lib/lobby";
import { hasLobbyAtom, lobbyStoppedAtom, lobbyViewAtom } from "@/state/lobby";
import { currentTableAtom } from "@/state/table";

import { parseLobbyTable } from "../../apiContract.ts";

/** Whether the lobby can't be drawn, for want of WebGL or of its files. */
export const hasLobbySceneFailedAtom = atom(false);

/** Which of `LOBBY_LOOKS` the lobby has. Only `/?lobby` changes it. */
export const lobbyLookNameAtom = atom<LobbyLookName>("walkway");
export const lobbyLookAtom = atom<LobbyLook>(
  (get) => LOBBY_LOOKS[get(lobbyLookNameAtom)],
);

/** Where the camera has come to rest. */
export type Landing = {
  /** Null for the lobby. */
  readonly table: string | null;
  /** Whether it glided there, so it stands at the table's start view. */
  readonly hasGlided: boolean;
};

/** Whether the camera is on its way between the lobby and a table. */
export const isGlidingAtom = atom(false);

/** Null while the camera is on its way. */
export const landingAtom = atom<Landing | null>(null);

/** The table whose full model is on the GPU, or null. */
export const warmTableAtom = atom<string | null>(null);

/** The lobby's tables that are drawn in it. One with no place is only in the list. */
export const placedTablesAtom = atom((get) =>
  (get(lobbyViewAtom)?.tables ?? []).flatMap((table) => {
    const game = parseLobbyTable(table.name)?.game;
    const place = tablePlace(table.name);
    return game === undefined || place === undefined
      ? []
      : [{ table, game, place }];
  }),
);

/** Where they stand, the same array until one comes or goes. */
export const tablePlacesAtom = selectAtom(
  placedTablesAtom,
  (tables) => tables.map(({ place }) => place),
  (before, after) =>
    before.length === after.length &&
    before.every((place, index) => place === after[index]),
);

/** Where the open table stands in the lobby that's drawn round it, or null in the lobby and at a table on a floor of its own. */
export const openPlaceAtom = atom((get) => {
  const table = get(currentTableAtom);
  return table === null || !get(hasLobbyAtom) || get(hasLobbySceneFailedAtom)
    ? null
    : (tablePlace(table) ?? null);
});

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
