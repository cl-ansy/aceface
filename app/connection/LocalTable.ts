import type {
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
  isBroke,
  MARKER_CENTS,
  createTableRules,
  createTable,
  redactEvent,
  SEAT_NUMBERS,
  sitRejection,
  viewFor,
  walletChangeCents,
} from "@aceface/engine/blackjack";
import { createRandomInt, shuffleCards } from "@aceface/engine";

import type {
  TableConnection,
  TableListener,
  Wallet,
  WalletListener,
} from "@/connection/TableConnection";

/** Where the player starts. */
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
 * deadlines go unused here. The wallet, which holds the player's balance while
 * they're not seated and their debt, lives in memory until a refresh.
 */
export function createLocalTable({
  rules = {},
  now = Date.now,
  shuffle = cryptoShuffle,
}: LocalTableOptions = {}): TableConnection {
  let { state } = answerShuffles(
    createTable(createTableRules(rules)),
    now(),
    shuffle,
  );
  let wallet: Wallet = { balanceCents: STARTING_BALANCE_CENTS, debtCents: 0 };
  let isClosed = false;
  const listeners = new Set<TableListener>();
  const walletListeners = new Set<WalletListener>();

  /** Nobody else sits here, so every seat taken is the player's. */
  function heldSeats(): ReadonlyArray<SeatNumber> {
    return SEAT_NUMBERS.filter((seat) => state.seats[seat] !== undefined);
  }

  function broadcast(message: ServerMessage): void {
    for (const listener of listeners) {
      listener(message);
    }
  }

  function setWallet(next: Wallet): void {
    wallet = next;
    for (const listener of walletListeners) {
      listener(wallet);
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
      view: viewFor(state, heldSeats()),
      events: result.events.map(redactEvent),
    });
    const changeCents = result.events.reduce(
      (total, event) => total + walletChangeCents(event),
      0,
    );
    if (changeCents !== 0) {
      setWallet({
        ...wallet,
        balanceCents: wallet.balanceCents + changeCents,
      });
    }
    return true;
  }

  function sitDown(seat: SeatNumber): void {
    const { balanceCents } = wallet;
    const reason = sitRejection(state.rules, heldSeats(), balanceCents);
    if (reason !== null) {
      broadcast({ kind: "rejected", reason });
      return;
    }
    run({ type: "join", seat, balanceCents });
  }

  function lendMarker(): void {
    const debtCents = wallet.debtCents + MARKER_CENTS;
    const [seat] = heldSeats();
    if (seat === undefined) {
      if (isBroke(wallet.balanceCents, state.rules)) {
        setWallet({
          balanceCents: wallet.balanceCents + MARKER_CENTS,
          debtCents,
        });
      }
      return;
    }
    if (
      canTakeMarker(state, seat) &&
      run({ type: "credit", seat, amountCents: MARKER_CENTS })
    ) {
      setWallet({ ...wallet, debtCents });
    }
  }

  sitDown(LOCAL_SEAT);

  return {
    sit(seat) {
      queueMicrotask(() => {
        sitDown(seat);
      });
    },
    send(seat, action) {
      queueMicrotask(() => {
        run({ ...action, seat });
      });
    },
    subscribe(listener) {
      if (isClosed) {
        return () => undefined;
      }
      listeners.add(listener);
      queueMicrotask(() => {
        if (listeners.has(listener)) {
          listener({ kind: "snapshot", view: viewFor(state, heldSeats()) });
        }
      });
      return () => {
        listeners.delete(listener);
      };
    },
    takeMarker() {
      queueMicrotask(lendMarker);
    },
    subscribeWallet(listener) {
      if (isClosed) {
        return () => undefined;
      }
      walletListeners.add(listener);
      queueMicrotask(() => {
        if (walletListeners.has(listener)) {
          listener(wallet);
        }
      });
      return () => {
        walletListeners.delete(listener);
      };
    },
    close() {
      isClosed = true;
      listeners.clear();
      walletListeners.clear();
    },
  };
}
