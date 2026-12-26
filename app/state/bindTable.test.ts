import { atom, createStore } from "jotai";
import { expect, test, vi } from "vitest";

import { publicView, viewFor } from "@aceface/engine/blackjack";
import type { PublicView, TableView } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import type { BlackjackTypes } from "@/connection/blackjack";
import { fakeConnection } from "@/connection/testing/fakeConnection";
import { bindTable } from "@/state/bindTable";
import type {
  GameBinding,
  GameSession,
  TableTimeline,
} from "@/state/bindTable";
import { heldSeatAtom } from "@/state/game";
import {
  rejectionAtom,
  sendActionAtom,
  sentMessageAtom,
} from "@/state/sending";
import { balanceCentsAtom } from "@/state/wallet";

const SEAT = 3;
const BALANCE_CENTS = 4200;

/** A game that keeps its views in atoms of its own, as a second game does. */
function otherGame(
  refused?: GameSession<BlackjackTypes>["refused"],
): GameBinding<BlackjackTypes> {
  const latestView = atom<TableView | null>(null);
  const displayedView = atom<PublicView | null>(null);
  return {
    atoms: {
      latestView,
      displayedView,
      hasBetOut: atom(false),
      isSeatBroke: atom(false),
    },
    setLatestView: (store, view) => store.set(latestView, view),
    setDisplayedView: (store, view) => store.set(displayedView, view),
    reset: (store) => {
      store.set(latestView, null);
      store.set(displayedView, null);
    },
    opensAt: () => null,
    isAnswered: () => true,
    lastAwaitedSeq: () => null,
    releasedSeat: () => null,
    unlockedBetCents: () => 0,
    start: () => ({
      received: () => undefined,
      landed: () => undefined,
      gaveUp: () => undefined,
      stop: () => undefined,
      ...(refused && { refused }),
    }),
  };
}

/** Shows each message as it comes. */
function instantTimeline(): TableTimeline<BlackjackTypes> {
  const listeners = new Set<
    Parameters<TableTimeline<BlackjackTypes>["subscribe"]>[0]
  >();
  return {
    receive: ({ view }) => {
      for (const listener of listeners) {
        listener(publicView(view), []);
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function seatedAtOtherGame(refused?: GameSession<BlackjackTypes>["refused"]) {
  const store = createStore();
  const { connection, broadcast } = fakeConnection();
  bindTable(store, connection, instantTimeline(), otherGame(refused));
  const state = seatedTable([SEAT], { balanceCents: BALANCE_CENTS });
  broadcast({ kind: "snapshot", view: viewFor(state, [SEAT]) });
  return { store, connection, broadcast };
}

test("the shared atoms read your seat from the bound game's latest view", () => {
  const { store } = seatedAtOtherGame();

  expect(store.get(heldSeatAtom)?.seat).toBe(SEAT);
});

test("the shared atoms read your balance from the bound game's displayed view", () => {
  const { store } = seatedAtOtherGame();

  expect(store.get(balanceCentsAtom)).toBe(BALANCE_CENTS);
});

test("an action goes out for the seat you hold at the bound game", () => {
  const { store, connection } = seatedAtOtherGame();

  store.set(sendActionAtom, { type: "leave" });

  expect(connection.send).toHaveBeenCalledWith(SEAT, { type: "leave" });
});

test("a refusal the game deals with shows nothing", () => {
  const { store, broadcast } = seatedAtOtherGame(() => true);

  broadcast({ kind: "rejected", reason: "seatTaken" });

  expect(store.get(rejectionAtom)).toBeNull();
});

test("a refusal the game leaves alone shows why", () => {
  const { store, broadcast } = seatedAtOtherGame(() => false);

  broadcast({ kind: "rejected", reason: "seatTaken" });

  expect(store.get(rejectionAtom)?.reason).toBe("seatTaken");
});

test("a game hears what was refused", () => {
  const refused = vi.fn(() => true);
  const { store, broadcast } = seatedAtOtherGame(refused);
  store.set(sentMessageAtom, { kind: "sit" });

  broadcast({ kind: "rejected", reason: "seatTaken" });

  expect(refused).toHaveBeenCalledWith("seatTaken", { kind: "sit" });
});

test("a game can send again as it deals with a refusal", () => {
  const { store, broadcast } = seatedAtOtherGame(() => {
    store.set(sentMessageAtom, { kind: "sit" });
    return true;
  });
  store.set(sentMessageAtom, { kind: "sit" });

  broadcast({ kind: "rejected", reason: "seatTaken" });

  expect(store.get(sentMessageAtom)).toEqual({ kind: "sit" });
});
