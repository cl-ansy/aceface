import { atom } from "jotai";

import type { LobbyConnection } from "@/connection/RemoteLobby";
import { isLobbyRefusal } from "@/connection/TableConnection";
import type {
  ConnectionStatus,
  LobbyRefusal,
  StoppedStatus,
} from "@/connection/TableConnection";
import type { Place } from "@/connection/tablePath";
import {
  connectionAtom,
  connectionStatusAtom,
  currentTableAtom,
  linkNoticeAtom,
  stoppedStatusAtom,
} from "@/state/table";
import type { LinkNotice } from "@/state/table";

import {
  GAME_NAMES,
  lobbyTableName,
  parseLobbyTable,
} from "../../apiContract.ts";
import type { LobbyView, MeAnswer } from "../../apiContract.ts";

// These belong to the page and outlive every table, so none of them is in `resetSharedState`.

/** The page's connection to its lobby, or null when it plays in the browser. */
export const lobbyConnectionAtom = atom<LobbyConnection | null>(null);

/** Whether there's a lobby to go to. */
export const hasLobbyAtom = atom((get) => get(lobbyConnectionAtom) !== null);

/** The lobby you're in as it last was, or null while you're in none. It's the last one's until the next lets you in. */
export const lobbyViewAtom = atom<LobbyView | null>(null);

export const lobbyCodeAtom = atom((get) => get(lobbyViewAtom)?.code ?? null);

export const lobbyStatusAtom = atom<ConnectionStatus>("connecting");

/** Why you're not in the lobby, held while you try again, or null. */
export const lobbyStoppedAtom = atom<StoppedStatus | null>(null);

export const lobbyLinkNoticeAtom = atom<LinkNotice | null>(null);

/** Why you're in this lobby and not where you asked to go. */
export type LobbyNotice = LobbyRefusal | "noTable";

export const lobbyNoticeAtom = atom<LobbyNotice | null>(null);

/** The table that has your money, as the server last said, or null. */
export const seatTableAtom = atom<string | null>(null);

/** Your wallet's balance for the lobby to show, as the server last said, or null while a table has your money, since the balance leaves that out. */
export const lobbyBalanceCentsAtom = atom<number | null>(null);

/** Takes what the server says of your wallet, or null while you're signed out. */
export const followWalletAtom = atom(
  null,
  (_get, set, wallet: Pick<MeAnswer, "tableId" | "balanceCents"> | null) => {
    set(seatTableAtom, wallet?.tableId ?? null);
    set(
      lobbyBalanceCentsAtom,
      wallet?.tableId === null ? wallet.balanceCents : null,
    );
  },
);

/** Forgets that a table has your money once it has turned you away, so nothing leads you back there. */
export const forgetSeatAtom = atom(null, (get, set, table: string | null) => {
  if (get(seatTableAtom) === table) {
    set(seatTableAtom, null);
  }
});

/** Goes to a lobby by its code, or to any for null, unless you're in one. */
export const enterLobbyAtom = atom(null, (get, set, code: string | null) => {
  if (isLobbyRefusal(get(lobbyStoppedAtom))) {
    set(lobbyStoppedAtom, null);
  }
  get(lobbyConnectionAtom)?.enter(code);
});

/** The code of the lobby you're in or whose table you're at, or null at a table outside one. */
export const lobbyHereAtom = atom((get) => {
  const table = get(currentTableAtom);
  return table === null
    ? get(lobbyCodeAtom)
    : (parseLobbyTable(table)?.lobby ?? null);
});

/** Whether the open table takes no bets until it's resumed, by the lobby's last word of it. */
export const isTablePausedAtom = atom((get) => {
  const table = get(currentTableAtom);
  const view = get(lobbyViewAtom);
  return (
    get(stoppedStatusAtom) === null &&
    view?.tables.find(({ name }) => name === table)?.phase === "paused"
  );
});

/** A place in a lobby whose code is known. */
export type LobbyPlace = Place & { readonly lobby: string };

/** Where a lobby's link, its code and its row lead, by the games of its tables: to its table when it has one, or else to the lobby. */
export function lobbyPlace(
  lobby: string,
  games: ReadonlyArray<string>,
): LobbyPlace {
  const game = GAME_NAMES.find((name) => name === games[0]);
  return {
    lobby,
    table:
      games.length === 1 && game !== undefined
        ? lobbyTableName({ lobby, game, number: 1 })
        : null,
  };
}

/**
 * What Invite shares, the lobby you're in or whose table you're at. Null when no
 * link would bring anyone here, as at a table outside a lobby.
 */
export const inviteAtom = atom((get): LobbyPlace | null => {
  const lobby = get(lobbyHereAtom);
  const isMissing =
    get(currentTableAtom) !== null && get(stoppedStatusAtom) === "tableMissing";
  if (lobby === null || isMissing) {
    return null;
  }
  const view = get(lobbyViewAtom);
  const tables = view?.code === lobby ? view.tables : [];
  return lobbyPlace(
    lobby,
    tables.map(({ game }) => game),
  );
});

/** How the link to what the page shows stands: the table's, or the lobby's with no table open. */
export const placeStatusAtom = atom((get) =>
  get(currentTableAtom) === null
    ? get(lobbyStatusAtom)
    : get(connectionStatusAtom),
);

export const placeLinkNoticeAtom = atom((get) =>
  get(currentTableAtom) === null
    ? get(lobbyLinkNoticeAtom)
    : get(linkNoticeAtom),
);

/** Tries again after a status that waits for you to. */
export const reconnectAtom = atom(null, (get) => {
  get(connectionAtom)?.reconnect();
  get(lobbyConnectionAtom)?.reconnect();
});
