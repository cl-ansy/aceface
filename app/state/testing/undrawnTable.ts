import type { Store } from "jotai";

import { fakeLobby } from "@/connection/testing/fakeLobby";
import { lobbyConnectionAtom } from "@/state/lobby";
import { landingAtom, warmTableAtom } from "@/state/lobbyScene";
import { currentTableAtom } from "@/state/table";

/** Puts the page at a lobby's table while the lobby still draws the low one there. Returns what draws it in full. */
export function undrawnTable(store: Store, table: string): () => void {
  store.set(lobbyConnectionAtom, fakeLobby().connection);
  store.set(currentTableAtom, table);
  store.set(landingAtom, { table, hasGlided: false });
  return () => store.set(warmTableAtom, table);
}
