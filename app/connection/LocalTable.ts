import type {
  TableEvent,
  PlayerAction,
  TableIntent,
  SeatNumber,
  TableRules,
  Hand,
  TableState,
} from "@aceface/engine/blackjack";
import {
  canTakeMarker,
  MARKER_CENTS,
  reduce,
  createTableRules,
  createTable,
  redactEvent,
  viewFor,
} from "@aceface/engine/blackjack";
import { shuffleCards } from "@aceface/engine";

import { createRandomInt } from "@/connection/randomInt";
import type {
  DebtListener,
  TableConnection,
  TableListener,
  TableMessage,
} from "@/connection/TableConnection";

export const LOCAL_SEAT: SeatNumber = 3;
export const STARTING_BALANCE_CENTS = 100_000;

export type LocalTableOptions = {
  readonly rules?: Partial<TableRules>;
  readonly now?: () => number;
  readonly shuffle?: (cards: Hand) => Hand;
};

// Bound to `crypto`: Chromium throws "Illegal invocation" on an unbound
// getRandomValues, and Node doesn't, so no test would catch the loss.
const cryptoRandomInt = createRandomInt((array) =>
  crypto.getRandomValues(array),
);

function cryptoShuffle(cards: Hand): Hand {
  return shuffleCards(cards, cryptoRandomInt);
}

function hostApply(state: TableState, intent: TableIntent, now: number) {
  const result = reduce(state, intent, now);
  if (result.kind === "rejected") {
    throw new Error(`The host's ${intent.type} was refused: ${result.reason}`);
  }
  return result;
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
  let state = createTable(createTableRules(rules));
  let isClosed = false;
  let debtCents = 0;
  const listeners = new Set<TableListener>();
  const debtListeners = new Set<DebtListener>();

  /** Answers every shuffle the reducer asks for. */
  function settleShuffles(events: Array<TableEvent>): void {
    while (state.pendingShuffle !== null) {
      const result = hostApply(
        state,
        { type: "shuffle", order: shuffle(state.pendingShuffle) },
        now(),
      );
      state = result.state;
      events.push(...result.events);
    }
  }

  function broadcast(message: TableMessage): void {
    for (const listener of listeners) {
      listener(message);
    }
  }

  /** A refused intent changes nothing and sends nothing. False when refused. */
  function run(intent: TableIntent): boolean {
    if (isClosed) {
      return false;
    }
    const result = reduce(state, intent, now());
    if (result.kind === "rejected" || result.state === state) {
      return false;
    }
    state = result.state;
    const events = [...result.events];
    settleShuffles(events);
    broadcast({
      kind: "update",
      view: viewFor(state, LOCAL_SEAT),
      events: events.map(redactEvent),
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

  settleShuffles([]);
  state = hostApply(
    state,
    { type: "join", seat: LOCAL_SEAT, balanceCents: STARTING_BALANCE_CENTS },
    now(),
  ).state;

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
          listener({ kind: "snapshot", view: viewFor(state, LOCAL_SEAT) });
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
