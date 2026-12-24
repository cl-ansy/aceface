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
  currentTableAtom,
  isHandInTheWayAtom,
  switchTableAtom,
  tableSwitchAtom,
} from "@/state/blackjackAtoms";

export type TableDialog = "lobby" | "new" | "join" | "invite";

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

type TableRequest = { readonly name: string | null; readonly key: string };

/** The last request for a table, with the name as it was sent. It outlives the failure `newTableAtom` drops as the dialog opens, since the server may have made the table. */
const tableRequestAtom = atom<TableRequest | null>(null);

/** Makes a table, unless this page has one or is waiting for one. The same name again asks with the same key, so it never makes two. */
export const makeTableAtom = atom(null, async (get, set, name: string) => {
  const kind = get(newTableAtom)?.kind;
  if (kind === "making" || kind === "made") {
    return;
  }
  const last = get(tableRequestAtom);
  const sent = sentName(name);
  const { key } = last?.name === sent ? last : { key: crypto.randomUUID() };
  set(tableRequestAtom, { name: sent, key });
  set(newTableAtom, { kind: "making", name });
  const answer = await requestNewTable(name, key);
  set(newTableAtom, answer.kind === "failed" ? { ...answer, name } : answer);
});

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

/** The open dialog about tables, or null. Opening one takes down an old failure, and the lobby loads a new list. */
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
    if (dialog === "lobby") {
      set(lobbyAtom, null);
      void set(loadLobbyAtom);
    }
  },
);

/** Why a code didn't take you to its table. */
export type JoinFailure =
  "missing" | "alreadyHere" | "handInTheWay" | "notNow" | "noAnswer" | "failed";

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
    return get(isHandInTheWayAtom) ? "handInTheWay" : "notNow";
  },
);
