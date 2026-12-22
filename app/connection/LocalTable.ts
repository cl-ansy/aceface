import type {
  PlayerAction,
  ServerMessage,
  Shuffle,
  TableIntent,
  SeatNumber,
  TableRules,
  Hand,
} from "@aceface/engine/blackjack";
import {
  answerShuffles,
  applyIntent,
  canTakeMarker,
  MARKER_CENTS,
  createTableRules,
  createTable,
  redactEvent,
  viewFor,
} from "@aceface/engine/blackjack";
import { createRandomInt, shuffleCards } from "@aceface/engine";

import type {
  DebtListener,
  TableConnection,
  TableListener,
} from "@/connection/TableConnection";

export const LOCAL_SEAT: SeatNumber = 3;
export const STARTING_BALANCE_CENTS = 100_000;

export type LocalTableOptions = {
  readonly rules?: Partial<TableRules>;
  readonly now?: () => number;
  readonly shuffle?: Shuffle;
};

// Bound to `crypto`: Chromium throws "Illegal invocation" on an unbound
// getRandomValues, and Node doesn't, so no test would catch the loss.
const cryptoRandomInt = createRandomInt((array) =>
  crypto.getRandomValues(array),
);

function cryptoShuffle(cards: Hand): Hand {
  return shuffleCards(cards, cryptoRandomInt);
}

/**
 * Runs the reducer in the browser, as Multiplayer's table Durable Object will
 * on the server. It sets no timers: they keep a slow player from holding up the
 * others, and this table only ever has the local player, so the reducer's
 * deadlines go unused here. It has no wallet either, so a marker credits the
 * seat, and the debt lives in memory until a refresh clears it with the
 * balance.
 */
export function createLocalTable({
  rules = {},
  now = Date.now,
  shuffle = cryptoShuffle,
}: LocalTableOptions = {}): TableConnection {
  const opened = answerShuffles(
    createTable(createTableRules(rules)),
    now(),
    shuffle,
  );
  const joined = applyIntent(
    opened.state,
    { type: "join", seat: LOCAL_SEAT, balanceCents: STARTING_BALANCE_CENTS },
    now(),
    shuffle,
  );
  if (joined.kind === "rejected") {
    throw new Error(`The host's join was refused: ${joined.reason}`);
  }
  let { state } = joined;
  let isClosed = false;
  let debtCents = 0;
  const listeners = new Set<TableListener>();
  const debtListeners = new Set<DebtListener>();

  function broadcast(message: ServerMessage): void {
    for (const listener of listeners) {
      listener(message);
    }
  }

  /** A refused intent changes nothing and sends the reason. False when refused. */
  function run(intent: TableIntent): boolean {
    if (isClosed) {
      return false;
    }
    const result = applyIntent(state, intent, now(), shuffle);
    if (result.kind === "rejected") {
      broadcast({ kind: "rejected", reason: result.reason });
      return false;
    }
    state = result.state;
    broadcast({
      kind: "update",
      view: viewFor(state, [LOCAL_SEAT]),
      events: result.events.map(redactEvent),
    });
    return true;
  }

  function lendMarker(): void {
    if (
      !canTakeMarker(state, LOCAL_SEAT) ||
      !run({ type: "credit", seat: LOCAL_SEAT, amountCents: MARKER_CENTS })
    ) {
      return;
    }
    debtCents += MARKER_CENTS;
    for (const listener of debtListeners) {
      listener(debtCents);
    }
  }

  return {
    send(action: PlayerAction) {
      queueMicrotask(() => {
        run({ ...action, seat: LOCAL_SEAT });
      });
    },
    subscribe(listener) {
      if (isClosed) {
        return () => undefined;
      }
      listeners.add(listener);
      queueMicrotask(() => {
        if (listeners.has(listener)) {
          listener({ kind: "snapshot", view: viewFor(state, [LOCAL_SEAT]) });
        }
      });
      return () => {
        listeners.delete(listener);
      };
    },
    takeMarker() {
      queueMicrotask(lendMarker);
    },
    subscribeDebt(listener) {
      if (isClosed) {
        return () => undefined;
      }
      debtListeners.add(listener);
      queueMicrotask(() => {
        if (debtListeners.has(listener)) {
          listener(debtCents);
        }
      });
      return () => {
        debtListeners.delete(listener);
      };
    },
    close() {
      isClosed = true;
      listeners.clear();
      debtListeners.clear();
    },
  };
}
