import type { Scene, WebGLRenderer } from "three";
import { atom } from "jotai";

import { LOBBY_TABLES, MORE_LOBBY_TABLES } from "@/scene/dev/lobby/lobbyTables";
import type { LobbyTable } from "@/scene/dev/lobby/lobbyTables";
import { TABLE_VIEWS } from "@/scene/dev/lobby/lobbyViews";
import type { TableView } from "@/scene/dev/lobby/lobbyViews";

export type Stage = {
  readonly gl: WebGLRenderer;
  readonly scene: Scene;
};

export type FirstFrame = {
  readonly ms: number;
  readonly modelBytes: number;
  readonly otherBytes: number;
};

export type SwapReading = {
  readonly table: string;
  /** From the tap to the full table. */
  readonly toShownMs: number;
  /** The longest frame on the way, and from the swap on. */
  readonly longestBeforeMs: number;
  readonly longestAfterMs: number;
};

export const stageAtom = atom<Stage | null>(null);
export const hasMoreTablesAtom = atom(false);
export const tablesAtom = atom((get) =>
  get(hasMoreTablesAtom) ? MORE_LOBBY_TABLES : LOBBY_TABLES,
);

/** The table you're at or on your way to, or null in the lobby. */
export const atTableAtom = atom<LobbyTable | null>(null);
export const tableViewAtom = atom<TableView | null>(null);
/** Whether the camera has come to the table. */
export const hasLandedAtom = atom(false);
/** Whether the full table's maps and shaders are on the GPU. */
export const isFullReadyAtom = atom(false);
/** Whether the low table is kept up at a table, to look at it from there. */
export const isLowHeldAtom = atom(false);
/** Whether the full table can take the low one's place. */
export const canShowFullAtom = atom(
  (get) => get(hasLandedAtom) && get(isFullReadyAtom),
);
export const isFullShownAtom = atom(
  (get) => get(canShowFullAtom) && !get(isLowHeldAtom),
);
/** The table under the pointer in the lobby. */
export const hoveredTableAtom = atom<LobbyTable | null>(null);
/** The table whose edge is lit, which is the one under the pointer, or the one you've picked until its full table can show. */
export const edgeLitTableAtom = atom((get) => {
  const at = get(atTableAtom);
  if (at === null) {
    return get(hoveredTableAtom);
  }
  return get(canShowFullAtom) ? null : at;
});

export const firstFrameAtom = atom<FirstFrame | null>(null);
export const swapsAtom = atom<ReadonlyArray<SwapReading>>([]);

export const goToTableAtom = atom(null, (_get, set, table: LobbyTable) => {
  set(hasLandedAtom, false);
  set(isFullReadyAtom, false);
  set(isLowHeldAtom, false);
  set(hoveredTableAtom, null);
  set(tableViewAtom, TABLE_VIEWS[table.game][0]);
  set(atTableAtom, table);
});

export const goToLobbyAtom = atom(null, (_get, set) => {
  set(hasLandedAtom, false);
  set(isFullReadyAtom, false);
  set(tableViewAtom, null);
  set(atTableAtom, null);
});

export const showMoreTablesAtom = atom(null, (_get, set, hasMore: boolean) => {
  set(goToLobbyAtom);
  set(hasMoreTablesAtom, hasMore);
});
