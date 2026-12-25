import type {
  ServerMessage,
  TableIntent,
  SeatNumber,
  TableRules,
  Hand,
} from "@aceface/engine/blackjack";
import {
  applyIntent,
  canTakeMarker,
  isBroke,
  MARKER_CENTS,
  createTableRules,
  openTable,
  redactEvent,
  SEAT_NUMBERS,
  sitRejection,
  viewFor,
  walletChange,
} from "@aceface/engine/blackjack";
import { createRandomInt, shuffleCards } from "@aceface/engine";
import type { Shuffle } from "@aceface/engine";

import type {
  TableConnection,
  TableListener,
  Wallet,
  WalletListener,
} from "@/connection/TableConnection";
import { MAIN_TABLE } from "@/connection/tablePath";

import { STARTING_GRANT_CENTS } from "../../apiContract.ts";

/** Where the player starts. */
export const LOCAL_SEAT: SeatNumber = 3;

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
 * Runs the reducer in the browser, as the table's Durable Object does on the
 * server. It sets no timers: they keep a slow player from holding up the
 * others, and this table only ever has the local player, so the reducer's
 * deadlines go unused here. The wallet, which holds the player's balance while
 * they're not seated and their debt, lives in memory until a refresh.
 */
export function createLocalTable({
  rules = {},
  now = Date.now,
  shuffle = cryptoShuffle,
}: LocalTableOptions = {}): TableConnection {
  let state = openTable(createTableRules(rules), now(), shuffle);
  let wallet: Omit<Wallet, "isBankruptToday" | "tableId"> = {
    balanceCents: STARTING_GRANT_CENTS,
    debtCents: 0,
  };
  let bankruptOn: string | null = null;
  const paidKeys = new Set<string>();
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

  function today(): string {
    return new Date(now()).toISOString().slice(0, "YYYY-MM-DD".length);
  }

  function reportedWallet(): Wallet {
    return {
      ...wallet,
      isBankruptToday: bankruptOn === today(),
      tableId: heldSeats().length > 0 ? MAIN_TABLE : null,
    };
  }

  function setWallet(next: typeof wallet): void {
    wallet = next;
    for (const listener of walletListeners) {
      listener(reportedWallet());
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
    const changes = result.events.flatMap((event) => walletChange(event) ?? []);
    // A seat left with nothing in it is reported too.
    if (changes.length > 0) {
      setWallet({
        ...wallet,
        balanceCents: changes.reduce(
          (balance, { cents }) => balance + cents,
          wallet.balanceCents,
        ),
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

  function lendMarker(): boolean {
    const debtCents = wallet.debtCents + MARKER_CENTS;
    const [seat] = heldSeats();
    if (seat === undefined) {
      if (!isBroke(wallet.balanceCents, state.rules)) {
        return false;
      }
      setWallet({
        balanceCents: wallet.balanceCents + MARKER_CENTS,
        debtCents,
      });
      return true;
    }
    if (
      !canTakeMarker(state, seat) ||
      !run({ type: "credit", seat, amountCents: MARKER_CENTS })
    ) {
      return false;
    }
    setWallet({ ...wallet, debtCents });
    return true;
  }

  function repay(amountCents: number, key: string): boolean {
    if (paidKeys.has(key)) {
      return true;
    }
    const { balanceCents, debtCents } = wallet;
    if (
      isClosed ||
      !Number.isInteger(amountCents) ||
      amountCents <= 0 ||
      amountCents > Math.min(balanceCents, debtCents)
    ) {
      return false;
    }
    paidKeys.add(key);
    setWallet({
      balanceCents: balanceCents - amountCents,
      debtCents: debtCents - amountCents,
    });
    return true;
  }

  function goBankrupt(): boolean {
    if (
      isClosed ||
      heldSeats().length > 0 ||
      !isBroke(wallet.balanceCents, state.rules) ||
      wallet.debtCents === 0 ||
      bankruptOn === today()
    ) {
      return false;
    }
    bankruptOn = today();
    setWallet({
      balanceCents: wallet.balanceCents + STARTING_GRANT_CENTS,
      debtCents: 0,
    });
    return true;
  }

  sitDown(LOCAL_SEAT);

  return {
    hasTimeLimits: false,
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
    takeMarker: () => Promise.resolve().then(lendMarker),
    subscribeWallet(listener) {
      if (isClosed) {
        return () => undefined;
      }
      walletListeners.add(listener);
      queueMicrotask(() => {
        if (walletListeners.has(listener)) {
          listener(reportedWallet());
        }
      });
      return () => {
        walletListeners.delete(listener);
      };
    },
    subscribeNames: () => () => undefined,
    repayDebt: (amountCents, key) => Promise.resolve(repay(amountCents, key)),
    declareBankruptcy: () => Promise.resolve(goBankrupt()),
    subscribeStatus(listener) {
      let isSubscribed = !isClosed;
      queueMicrotask(() => {
        if (isSubscribed) {
          listener("online");
        }
      });
      return () => {
        isSubscribed = false;
      };
    },
    reconnect: () => undefined,
    close() {
      isClosed = true;
      listeners.clear();
      walletListeners.clear();
    },
  };
}
