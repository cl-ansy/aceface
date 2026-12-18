import { atom } from "jotai";
import type { Store } from "jotai";

import type { PlayerAction } from "@game/blackjack/intents";
import type { TableView } from "@game/protocol";

import type { TableConnection } from "@/connection/TableConnection";

export const tableViewAtom = atom<TableView | null>(null);

const connectionAtom = atom<TableConnection | null>(null);

export const sendIntentAtom = atom(null, (get, _set, action: PlayerAction) => {
  get(connectionAtom)?.send(action);
});

export function bindTableConnection(
  store: Store,
  connection: TableConnection,
): () => void {
  store.set(connectionAtom, connection);
  const unsubscribe = connection.subscribe((message) => {
    store.set(tableViewAtom, message.view);
  });

  return () => {
    unsubscribe();
    store.set(connectionAtom, null);
  };
}

export const rulesAtom = atom((get) => get(tableViewAtom)?.rules ?? null);

export const shoeAtom = atom((get) => get(tableViewAtom)?.shoe ?? null);

export const roundAtom = atom((get) => get(tableViewAtom)?.round ?? null);

export const playersAtom = atom((get) => get(tableViewAtom)?.players ?? null);

export const playerOneAtom = atom((get) => get(playersAtom)?.[1] ?? null);
export const playerTwoAtom = atom((get) => get(playersAtom)?.[2] ?? null);
export const playerThreeAtom = atom((get) => get(playersAtom)?.[3] ?? null);
export const playerFourAtom = atom((get) => get(playersAtom)?.[4] ?? null);
export const playerFiveAtom = atom((get) => get(playersAtom)?.[5] ?? null);

export const dealerAtom = atom((get) => get(tableViewAtom)?.dealer ?? null);
