import type { Scene, WebGLRenderer } from "three";
import { atom } from "jotai";

import { LOBBY_TABLES, MORE_LOBBY_TABLES } from "@/scene/dev/lobby/lobbyTables";
import type { LobbyTable } from "@/scene/dev/lobby/lobbyTables";
import { TABLE_VIEWS } from "@/scene/dev/lobby/lobbyViews";
import type { TableView } from "@/scene/dev/lobby/lobbyViews";
import type { LowKind } from "@/scene/lobby/lobbyModels";

import type { GameName } from "../../../../apiContract.ts";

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
  readonly kind: LowKind;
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
export const lowKindAtom = atom<LowKind>("baked1024");
/** The game whose low tables stand in a row beside the full one, in place of the lobby. */
export const comparedGameAtom = atom<GameName | null>(null);

/** The table you're at or on your way to, or null in the lobby. */
export const atTableAtom = atom<LobbyTable | null>(null);
export const tableViewAtom = atom<TableView | null>(null);
/** Whether the camera has come to the table. */
export const hasLandedAtom = atom(false);
/** Whether the full table's maps and shaders are on the GPU. */
export const isFullReadyAtom = atom(false);
/** Whether the low table is kept up at a table, to look at it from there. */
export const isLowHeldAtom = atom(false);
export const isFullShownAtom = atom(
  (get) => get(hasLandedAtom) && get(isFullReadyAtom) && !get(isLowHeldAtom),
);

export const firstFrameAtom = atom<FirstFrame | null>(null);
export const swapsAtom = atom<ReadonlyArray<SwapReading>>([]);

export const goToTableAtom = atom(null, (_get, set, table: LobbyTable) => {
  set(hasLandedAtom, false);
  set(isFullReadyAtom, false);
  set(isLowHeldAtom, false);
  set(tableViewAtom, TABLE_VIEWS[table.game][0]);
  set(atTableAtom, table);
});

export const goToLobbyAtom = atom(null, (_get, set) => {
  set(hasLandedAtom, false);
  set(isFullReadyAtom, false);
  set(tableViewAtom, null);
  set(atTableAtom, null);
  set(comparedGameAtom, null);
});

export const showMoreTablesAtom = atom(null, (_get, set, hasMore: boolean) => {
  set(goToLobbyAtom);
  set(hasMoreTablesAtom, hasMore);
});

export const showLowKindAtom = atom(null, (_get, set, kind: LowKind) => {
  set(lowKindAtom, kind);
  set(isLowHeldAtom, true);
});

export const compareAtom = atom(null, (_get, set, game: GameName) => {
  set(goToLobbyAtom);
  set(comparedGameAtom, game);
});
