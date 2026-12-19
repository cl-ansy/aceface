import type { TableEvent } from "@game/blackjack/events";
import type { PlayerAction, TableIntent } from "@game/blackjack/intents";
import { reduce } from "@game/blackjack/reducer";
import { createTableRules } from "@game/blackjack/rules";
import type { SeatNumber, TableRules } from "@game/blackjack/rules";
import { createTable } from "@game/blackjack/state";
import type { Hand, TableState } from "@game/blackjack/state";
import { redactEvent, viewFor } from "@game/blackjack/view";
import { shuffleCards } from "@game/shoe";

import { createRandomInt } from "@/connection/randomInt";
import type {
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

/** Runs the reducer in the browser, as phase 7's Durable Object will on the server. */
export function createLocalTable({
  rules = {},
  now = Date.now,
  shuffle = cryptoShuffle,
}: LocalTableOptions = {}): TableConnection {
  let state = createTable(createTableRules(rules));
  let timer: ReturnType<typeof setTimeout> | null = null;
  let isClosed = false;
  const listeners = new Set<TableListener>();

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

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function scheduleTimer(): void {
    clearTimer();
    const deadline = state.nextDeadline;
    if (deadline === null || isClosed) {
      return;
    }
    timer = setTimeout(
      () => {
        timer = null;
        run({ type: "timerExpired", deadlineId: deadline.id });
      },
      Math.max(0, deadline.at - now()),
    );
  }

  /** A refused intent changes nothing and sends nothing. */
  function run(intent: TableIntent): void {
    if (isClosed) {
      return;
    }
    const result = reduce(state, intent, now());
    if (result.kind === "rejected" || result.state === state) {
      return;
    }
    state = result.state;
    const events = [...result.events];
    settleShuffles(events);
    // Before the broadcast, so a listener that throws can't leave the
    // table with no timer to move it on.
    scheduleTimer();
    broadcast({
      kind: "update",
      view: viewFor(state, LOCAL_SEAT),
      events: events.map(redactEvent),
    });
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
    close() {
      isClosed = true;
      clearTimer();
      listeners.clear();
    },
  };
}
