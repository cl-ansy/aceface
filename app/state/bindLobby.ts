import type { Store } from "jotai";

import type { LobbyConnection } from "@/connection/RemoteLobby";
import { isStopped } from "@/connection/TableConnection";
import { createLinkNotice } from "@/state/linkNotice";
import {
  lobbyConnectionAtom,
  lobbyLinkNoticeAtom,
  lobbyStatusAtom,
  lobbyStoppedAtom,
  lobbyViewAtom,
} from "@/state/lobby";

/** Binds the page's lobby to the store, for as long as the page is open. */
export function bindLobby(store: Store, connection: LobbyConnection): void {
  const linkNotice = createLinkNotice(store, lobbyLinkNoticeAtom);
  store.set(lobbyConnectionAtom, connection);
  connection.subscribe((view) => store.set(lobbyViewAtom, view));
  connection.subscribeStatus((status) => {
    store.set(lobbyStatusAtom, status);
    if (status === "online") {
      linkNotice.hide();
      store.set(lobbyStoppedAtom, null);
    } else if (isStopped(status)) {
      linkNotice.hide();
      store.set(lobbyStoppedAtom, status);
    } else if (store.get(lobbyStoppedAtom) === null) {
      linkNotice.show(status);
    }
  });
}
