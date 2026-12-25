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

import { createFeed } from "@/connection/feed";
import type {
  ConnectionStatus,
  TableConnection,
  Wallet,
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
  const lentKeys = new Set<string>();
  let isClosed = false;
  const messages = createFeed<ServerMessage>(() => ({
    kind: "snapshot",
    view: viewFor(state, heldSeats()),
  }));
  const wallets = createFeed(reportedWallet);
  const statuses = createFeed<ConnectionStatus>(() => "online");

  /** Nobody else sits here, so every seat taken is the player's. */
  function heldSeats(): ReadonlyArray<SeatNumber> {
    return SEAT_NUMBERS.filter((seat) => state.seats[seat] !== undefined);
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
    wallets.tell(reportedWallet());
  }

  /** A refused intent changes nothing and sends the reason. False when refused. */
  function run(intent: TableIntent): boolean {
    if (isClosed) {
      return false;
    }
    const result = applyIntent(state, intent, now(), shuffle);
    if (result.kind === "rejected") {
      messages.tell({ kind: "rejected", reason: result.reason });
      return false;
    }
    state = result.state;
    const changes = result.events.flatMap((event) => walletChange(event) ?? []);
    // A marker is the only credit here, so what it adds to a seat is owed.
    const lentCents = intent.type === "credit" ? intent.amountCents : 0;
    // Before any listener hears of it, since one that throws ends the run.
    wallet = {
      balanceCents: changes.reduce(
        (balance, { cents }) => balance + cents,
        wallet.balanceCents,
      ),
      debtCents: wallet.debtCents + lentCents,
    };
    messages.tell({
      kind: "update",
      view: viewFor(state, heldSeats()),
      events: result.events.map(redactEvent),
    });
    // A seat left with nothing in it is reported too.
    if (changes.length > 0 || lentCents > 0) {
      wallets.tell(reportedWallet());
    }
    return true;
  }

  function sitDown(seat: SeatNumber): void {
    const { balanceCents } = wallet;
    const reason = sitRejection(state.rules, heldSeats(), balanceCents);
    if (reason !== null) {
      messages.tell({ kind: "rejected", reason });
      return;
    }
    run({ type: "join", seat, balanceCents });
  }

  function lendMarker(key: string): boolean {
    if (lentKeys.has(key)) {
      return true;
    }
    const [seat] = heldSeats();
    const canLend =
      seat === undefined
        ? isBroke(wallet.balanceCents, state.rules)
        : canTakeMarker(state, seat);
    if (isClosed || !canLend) {
      return false;
    }
    lentKeys.add(key);
    if (seat !== undefined) {
      return run({ type: "credit", seat, amountCents: MARKER_CENTS });
    }
    setWallet({
      balanceCents: wallet.balanceCents + MARKER_CENTS,
      debtCents: wallet.debtCents + MARKER_CENTS,
    });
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
    subscribe: messages.subscribe,
    takeMarker: (key) => Promise.resolve().then(() => lendMarker(key)),
    subscribeWallet: wallets.subscribe,
    subscribeNames: () => () => undefined,
    repayDebt: (amountCents, key) =>
      Promise.resolve().then(() => repay(amountCents, key)),
    declareBankruptcy: () => Promise.resolve().then(goBankrupt),
    subscribeStatus: statuses.subscribe,
    reconnect: () => undefined,
    close() {
      isClosed = true;
      messages.close();
      wallets.close();
      statuses.close();
    },
  };
}
