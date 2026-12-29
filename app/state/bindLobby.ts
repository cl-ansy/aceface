import type { Store } from "jotai";

import type { LobbyConnection } from "@/connection/RemoteLobby";
import { isLobbyRefusal, isStopped } from "@/connection/TableConnection";
import { checkAccountAtom } from "@/state/accountAtoms";
import { createLinkNotice } from "@/state/linkNotice";
import {
  lobbyConnectionAtom,
  lobbyLinkNoticeAtom,
  lobbyNoticeAtom,
  lobbyStatusAtom,
  lobbyStoppedAtom,
  lobbyViewAtom,
  seatTableAtom,
} from "@/state/lobby";
import { currentTableAtom } from "@/state/table";

import type { LobbyView } from "../../apiContract.ts";

/** A table tells its lobby that a seat is free just before the seat's credits go back to the wallet, so asking at once would get the old answer. */
const CASH_OUT_MS = 1000;

function seatsTaken(view: LobbyView, table: string): number {
  return view.tables.find(({ name }) => name === table)?.taken.length ?? 0;
}

/** Binds the page's lobby to the store, for as long as the page is open. */
export function bindLobby(store: Store, connection: LobbyConnection): void {
  const linkNotice = createLinkNotice(store, lobbyLinkNoticeAtom);
  store.set(lobbyConnectionAtom, connection);
  let recheck: ReturnType<typeof setTimeout> | undefined;

  /** Nothing tells a page that its seat at a table it isn't at was given up. */
  function checkSeat(before: LobbyView | null, view: LobbyView): void {
    const table = store.get(seatTableAtom);
    if (
      table === null ||
      table === store.get(currentTableAtom) ||
      before?.code !== view.code ||
      seatsTaken(view, table) >= seatsTaken(before, table)
    ) {
      return;
    }
    clearTimeout(recheck);
    recheck = setTimeout(() => void store.set(checkAccountAtom), CASH_OUT_MS);
  }

  connection.subscribe((view) => {
    const before = store.get(lobbyViewAtom);
    store.set(lobbyViewAtom, view);
    checkSeat(before, view);
  });
  connection.subscribeRefusals((refusal) =>
    store.set(lobbyNoticeAtom, refusal),
  );
  connection.subscribeStatus((status) => {
    store.set(lobbyStatusAtom, status);
    if (status === "online") {
      linkNotice.hide();
      store.set(lobbyStoppedAtom, null);
    } else if (isStopped(status)) {
      linkNotice.hide();
      store.set(lobbyStoppedAtom, status);
      if (isLobbyRefusal(status)) {
        store.set(lobbyViewAtom, null);
      }
    } else if (store.get(lobbyStoppedAtom) === null) {
      linkNotice.show(status);
    }
  });
}
