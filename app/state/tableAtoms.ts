import { atom } from "jotai";

import {
  findTable,
  requestLobby,
  requestNewTable,
  sentName,
} from "@/session/tableRequests";
import type {
  LobbyTable,
  ReadFailure,
  TableRequestFailure,
} from "@/session/tableRequests";
import {
  announcementAtom,
  currentTableAtom,
  switchObstacleAtom,
  switchTableAtom,
  tableSwitchAtom,
} from "@/state/blackjackAtoms";
import {
  focusedTableAtom,
  hoveredTableAtom,
  listChoiceAtom,
} from "@/state/lobbyScene";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";
import type { SwitchObstacle } from "@/state/switching";

import { gameAt, MAIN_TABLE } from "../../apiContract.ts";
import type { GameName } from "../../apiContract.ts";

export type TableDialog = "playerTables" | "new" | "join" | "invite";

/** A table being made keeps the name it was given, so a form opened again meanwhile still has it. */
export type NewTable =
  | { readonly kind: "making"; readonly name: string }
  | { readonly kind: "made"; readonly code: string }
  | {
      readonly kind: "failed";
      readonly reason: TableRequestFailure;
      readonly name: string;
    };

/** The table you've made from this page. It stays, so opening the dialog again shows its code and makes no other. */
export const newTableAtom = atom<NewTable | null>(null);

type TableRequest = {
  readonly name: string | null;
  readonly game: GameName;
  readonly key: string;
};

/** The last request for a table, with the name as it was sent. It outlives the failure `newTableAtom` drops as the dialog opens, since the server may have made the table. */
const tableRequestAtom = atom<TableRequest | null>(null);

/** The game New table starts on: the one being made, or else this table's, or blackjack in the lobby. */
export const newTableGameAtom = atom((get) => {
  const request = get(tableRequestAtom);
  return get(newTableAtom)?.kind === "making" && request !== null
    ? request.game
    : gameAt(get(currentTableAtom) ?? MAIN_TABLE);
});

/**
 * Makes a table, unless this page has one or is waiting for one. The same name
 * and game again ask with the same key, so they never make two. Another game
 * needs another key, or the server would answer with the first one's table.
 */
export const makeTableAtom = atom(
  null,
  async (get, set, name: string, game: GameName) => {
    const kind = get(newTableAtom)?.kind;
    if (kind === "making" || kind === "made") {
      return;
    }
    const last = get(tableRequestAtom);
    const sent = sentName(name);
    const key =
      last !== null && last.name === sent && last.game === game
        ? last.key
        : crypto.randomUUID();
    set(tableRequestAtom, { name: sent, game, key });
    set(newTableAtom, { kind: "making", name });
    const answer = await requestNewTable(name, game, key);
    set(newTableAtom, answer.kind === "failed" ? { ...answer, name } : answer);
  },
);

export type Lobby = {
  /** The last list that came, or null before the first. */
  readonly tables: ReadonlyArray<LobbyTable> | null;
  readonly status: "loading" | "loaded" | ReadFailure;
};

export const lobbyAtom = atom<Lobby | null>(null);

/** Loads the lobby, with the rows it has left on show. Only the newest load's answer counts. */
export const loadLobbyAtom = atom(null, async (get, set) => {
  const loading: Lobby = {
    tables: get(lobbyAtom)?.tables ?? null,
    status: "loading",
  };
  set(lobbyAtom, loading);
  const answer = await requestLobby();
  if (get(lobbyAtom) !== loading) {
    return;
  }
  set(
    lobbyAtom,
    answer.kind === "failed"
      ? { ...loading, status: answer.reason }
      : { tables: answer.tables, status: "loaded" },
  );
});

/** A new object each time one opens, so what an opening started can tell it from the next. */
const shownDialogAtom = atom<{ readonly dialog: TableDialog } | null>(null);

/** The open dialog about tables, or null. Opening one takes down an old failure, and Player tables loads a new list. */
export const tableDialogAtom = atom(
  (get) => get(shownDialogAtom)?.dialog ?? null,
  (get, set, dialog: TableDialog | null) => {
    if (get(tableSwitchAtom)?.status === "failed") {
      set(tableSwitchAtom, null);
    }
    if (get(newTableAtom)?.kind === "failed") {
      set(newTableAtom, null);
    }
    set(shownDialogAtom, dialog === null ? null : { dialog });
    if (dialog === "playerTables") {
      set(lobbyAtom, null);
      void set(loadLobbyAtom);
    }
  },
);

/**
 * Puts back what belongs to the table you're leaving and not to its
 * connection. A table still being made is kept, so its code has somewhere to
 * go, but the last request isn't, or the same name and game would ask for the
 * first table again.
 */
export const leaveTableAtom = atom(null, (get, set) => {
  set(tableDialogAtom, null);
  set(rulesDialogAtom, null);
  set(announcementAtom, null);
  set(tableSwitchAtom, null);
  set(listChoiceAtom, null);
  // Neither is told that what it was over has gone.
  set(hoveredTableAtom, null);
  set(focusedTableAtom, null);
  if (get(newTableAtom)?.kind !== "making") {
    set(newTableAtom, null);
    set(tableRequestAtom, null);
  }
});

/** Why a code didn't take you to its table. */
export type JoinFailure =
  "missing" | "alreadyHere" | "notNow" | SwitchObstacle | ReadFailure;

/** Goes to the table with this code, or says why not. Closing the dialog while the server looks for it calls it off. */
export const joinTableAtom = atom(
  null,
  async (get, set, code: string): Promise<JoinFailure | null> => {
    const opening = get(shownDialogAtom);
    const lookup = await findTable(code);
    if (get(shownDialogAtom) !== opening) {
      return null;
    }
    if (lookup.kind === "missing") {
      return "missing";
    }
    if (lookup.kind === "failed") {
      return lookup.reason;
    }
    if (lookup.code === get(currentTableAtom)) {
      return "alreadyHere";
    }
    if (set(switchTableAtom, lookup.code)) {
      return null;
    }
    return get(switchObstacleAtom) ?? "notNow";
  },
);
