import { atom } from "jotai";

import {
  requestLobbies,
  requestNewLobby,
  sentName,
} from "@/session/tableRequests";
import type { NewLobbyFailure, ReadFailure } from "@/session/tableRequests";
import { forgetWantedLobby } from "@/state/accountAtoms";
import {
  announcementAtom,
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
import { statsDialogAtom } from "@/state/statsDialogAtom";

import { parseLobbyTable } from "../../apiContract.ts";
import type { GameName, OpenLobby } from "../../apiContract.ts";

export type TableDialog = "invite" | "lobbies" | "new";

/** What a new lobby was asked for with. It stays while the lobby is being made, so a form opened again meanwhile still has it. */
type LobbyChoices = {
  readonly name: string;
  readonly games: ReadonlyArray<GameName>;
};

export type NewLobby =
  | (LobbyChoices & { readonly kind: "making" })
  | (LobbyChoices & {
      readonly kind: "failed";
      readonly reason: NewLobbyFailure;
    })
  | {
      readonly kind: "made";
      readonly code: string;
      readonly games: ReadonlyArray<GameName>;
    };

/** The lobby you've made from this page. It stays, so opening the dialog again shows its code and makes no other. */
export const newLobbyAtom = atom<NewLobby | null>(null);

/** The last request for a lobby that hasn't given one, with the name as it was sent. It outlives the failure `newLobbyAtom` drops as the dialog opens, and the table you were at, since the server may have made the lobby. */
const lobbyRequestAtom = atom<{
  readonly name: string | null;
  readonly games: ReadonlyArray<GameName>;
  readonly key: string;
} | null>(null);

/**
 * Makes a lobby, unless this page has one or is waiting for one. The same name
 * and tables again ask with the same key, so they never make two. Other tables
 * need another key, or the server would answer with the first one's lobby.
 */
export const makeLobbyAtom = atom(
  null,
  async (get, set, name: string, games: ReadonlyArray<GameName>) => {
    const kind = get(newLobbyAtom)?.kind;
    if (kind === "making" || kind === "made") {
      return;
    }
    const last = get(lobbyRequestAtom);
    const sent = sentName(name);
    const key =
      last !== null && last.name === sent && last.games.join() === games.join()
        ? last.key
        : crypto.randomUUID();
    set(lobbyRequestAtom, { name: sent, games, key });
    set(newLobbyAtom, { kind: "making", name, games });
    const answer = await requestNewLobby(name, games, key);
    if (answer.kind === "failed") {
      set(newLobbyAtom, { ...answer, name, games });
      return;
    }
    forgetWantedLobby();
    set(lobbyRequestAtom, null);
    set(newLobbyAtom, { ...answer, games });
  },
);

export type Lobbies = {
  /** The last list that came, or null before the first. */
  readonly lobbies: ReadonlyArray<OpenLobby> | null;
  readonly status: "loading" | "loaded" | ReadFailure;
};

export const lobbiesAtom = atom<Lobbies | null>(null);

/** Why a row of the list didn't take you to its lobby, until the next try. */
export const lobbyRowFailureAtom = atom<JoinFailure | null>(null);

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

/** The open dialog about tables, or null. Opening one takes down an old failure, and Other lobbies loads a new list. */
export const tableDialogAtom = atom(
  (get) => get(shownDialogAtom)?.dialog ?? null,
  (get, set, dialog: TableDialog | null) => {
    if (get(tableSwitchAtom)?.status === "failed") {
      set(tableSwitchAtom, null);
    }
    if (get(newLobbyAtom)?.kind === "failed") {
      set(newLobbyAtom, null);
    }
    set(shownDialogAtom, dialog === null ? null : { dialog });
    if (dialog === "lobbies") {
      set(lobbiesAtom, null);
      set(lobbyRowFailureAtom, null);
      void set(loadLobbiesAtom);
    }
  },
);

/**
 * Puts back what belongs to the table you're leaving and not to its
 * connection. A lobby still being made is kept, so its code has somewhere to
 * go.
 */
export const leaveTableAtom = atom(null, (get, set) => {
  set(tableDialogAtom, null);
  set(rulesDialogAtom, null);
  set(statsDialogAtom, false);
  set(announcementAtom, null);
  set(tableSwitchAtom, null);
  set(listChoiceAtom, null);
  // Neither is told that what it was over has gone.
  set(hoveredTableAtom, null);
  set(focusedTableAtom, null);
  if (get(newLobbyAtom)?.kind !== "making") {
    set(newLobbyAtom, null);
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
