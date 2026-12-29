import { atom } from "jotai";

import {
  requestLobbies,
  requestNewTable,
  sentName,
} from "@/session/tableRequests";
import type { ReadFailure, TableRequestFailure } from "@/session/tableRequests";
import {
  announcementAtom,
  currentTableAtom,
  switchObstacleAtom,
  switchTableAtom,
  tableSwitchAtom,
} from "@/state/blackjackAtoms";
import {
  lobbyCodeAtom,
  lobbyHereAtom,
  lobbyPlace,
  seatTableAtom,
} from "@/state/lobby";
import {
  focusedTableAtom,
  hoveredTableAtom,
  listChoiceAtom,
} from "@/state/lobbyScene";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";

import { gameAt, MAIN_TABLE, parseLobbyTable } from "../../apiContract.ts";
import type { GameName, OpenLobby } from "../../apiContract.ts";

export type TableDialog = "invite" | "lobbies" | "new";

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

export type Lobbies = {
  /** The last list that came, or null before the first. */
  readonly lobbies: ReadonlyArray<OpenLobby> | null;
  readonly status: "loading" | "loaded" | ReadFailure;
};

export const lobbiesAtom = atom<Lobbies | null>(null);

/** Loads the open lobbies, with the rows there are left on show. Only the newest load's answer counts. */
export const loadLobbiesAtom = atom(null, async (get, set) => {
  const loading: Lobbies = {
    lobbies: get(lobbiesAtom)?.lobbies ?? null,
    status: "loading",
  };
  set(lobbiesAtom, loading);
  const answer = await requestLobbies(null);
  if (get(lobbiesAtom) !== loading) {
    return;
  }
  set(
    lobbiesAtom,
    answer.kind === "failed"
      ? { ...loading, status: answer.reason }
      : { lobbies: answer.lobbies, status: "loaded" },
  );
});

/** A new object each time one opens, so what an opening started can tell it from the next. */
const shownDialogAtom = atom<{ readonly dialog: TableDialog } | null>(null);

/** The open dialog about tables, or null. Opening one takes down an old failure, and Find a lobby loads a new list. */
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
    if (dialog === "lobbies") {
      set(lobbiesAtom, null);
      void set(loadLobbiesAtom);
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

/** Whether a lobby lets you in. A full one still does when it has your money. */
export function hasRoomFor(
  { code, isFull }: Pick<OpenLobby, "code" | "isFull">,
  seatTable: string | null,
): boolean {
  return (
    !isFull ||
    (seatTable !== null && parseLobbyTable(seatTable)?.lobby === code)
  );
}

/** Goes to a lobby, or to its table when it has only one. False when you can't go now. */
export const goToLobbyAtom = atom(
  null,
  (_get, set, { code, games }: Pick<OpenLobby, "code" | "games">): boolean => {
    const { lobby, table } = lobbyPlace(code, games);
    return set(switchTableAtom, table, { lobby });
  },
);

/** Why a lobby can't be gone to. */
export type LobbyFailure = "missing" | "full" | ReadFailure;

/** Asks the server for the lobby with this code, before anything here is left for it. Gives why not when it can't be gone to. */
export const findLobbyAtom = atom(
  null,
  async (get, _set, code: string): Promise<OpenLobby | LobbyFailure> => {
    const answer = await requestLobbies(code);
    if (answer.kind === "failed") {
      return answer.reason;
    }
    const [lobby] = answer.lobbies;
    if (lobby === undefined) {
      return "missing";
    }
    const canEnter =
      lobby.code === get(lobbyHereAtom) ||
      lobby.code === get(lobbyCodeAtom) ||
      hasRoomFor(lobby, get(seatTableAtom));
    return canEnter ? lobby : "full";
  },
);

/** Why a code or a row didn't take you to its lobby. */
export type JoinFailure = LobbyFailure | "alreadyHere" | "notNow";

/** A new object for each lobby picked, so only the last one's answer counts. */
const joiningAtom = atom<{ readonly code: string } | null>(null);

/**
 * Goes to the lobby with this code, or says why not, all but what
 * `switchObstacleAtom` already does. It's looked up first, so the dialog can
 * say so and no seat is left for nothing. Closing the dialog while it's looked
 * up, or picking another lobby, calls it off.
 */
export const joinLobbyAtom = atom(
  null,
  async (get, set, code: string): Promise<JoinFailure | null> => {
    const opening = get(shownDialogAtom);
    const joining = { code };
    set(joiningAtom, joining);
    const found = await set(findLobbyAtom, code);
    if (get(shownDialogAtom) !== opening || get(joiningAtom) !== joining) {
      return null;
    }
    if (typeof found === "string") {
      return found;
    }
    if (found.code === get(lobbyHereAtom)) {
      return "alreadyHere";
    }
    if (set(goToLobbyAtom, found) || get(switchObstacleAtom) !== null) {
      return null;
    }
    return "notNow";
  },
);
