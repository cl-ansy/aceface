import { atom } from "jotai";
import type { Atom, Store } from "jotai";

import type { PlayerAction } from "@game/blackjack/intents";
import { SEAT_NUMBERS } from "@game/blackjack/rules";
import type { SeatNumber } from "@game/blackjack/rules";
import type { ClientCard, HandView, TableView } from "@game/blackjack/view";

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

// Shared empties, so an atom with nothing to show keeps its value across
// updates and its components don't re-render.
const NO_CARDS: ReadonlyArray<ClientCard> = Object.freeze([]);
const NO_HANDS: ReadonlyArray<HandView> = Object.freeze([]);

export const dealerCardsAtom = atom((get) => {
  const view = get(tableViewAtom);
  return view && (view.round?.dealer ?? NO_CARDS);
});

const seatHandsAtoms: ReadonlyMap<
  SeatNumber,
  Atom<ReadonlyArray<HandView> | null>
> = new Map(
  SEAT_NUMBERS.map((seat) => [
    seat,
    atom((get) => {
      const view = get(tableViewAtom);
      if (view === null) {
        return null;
      }
      const hands =
        view.round?.hands.filter((hand) => hand.seat === seat) ?? NO_HANDS;
      return hands.length === 0 ? NO_HANDS : hands;
    }),
  ]),
);

/** The seat's hands this round, in play order. */
export function seatHandsAtom(
  seat: SeatNumber,
): Atom<ReadonlyArray<HandView> | null> {
  const handsAtom = seatHandsAtoms.get(seat);
  if (!handsAtom) {
    throw new Error(`No hands atom for seat ${seat}`);
  }
  return handsAtom;
}

export const youAtom = atom((get) => get(tableViewAtom)?.you ?? null);

export const legalActionsAtom = atom((get) => get(youAtom)?.actions ?? null);

export const balanceCentsAtom = atom((get) => {
  const view = get(tableViewAtom);
  const you = get(youAtom);
  return (you && view?.seats[you.seat]?.balanceCents) ?? null;
});
