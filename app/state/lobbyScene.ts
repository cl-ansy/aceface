import { atom } from "jotai";

import { tablePlace } from "@/lib/lobby";
import { hasLobbyAtom, lobbyViewAtom } from "@/state/lobby";
import { currentTableAtom } from "@/state/table";

import { parseLobbyTable } from "../../apiContract.ts";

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
