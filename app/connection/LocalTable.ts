import { createRandomInt } from "@aceface/engine";
import type {
  GameAction,
  GameEvent,
  GameIntent,
  GameState,
  GameStats,
  RandomInt,
  RoundResult,
  TableGame,
} from "@aceface/engine";

import { createFeed } from "@/connection/feed";
import type {
  ConnectionStatus,
  ServerMessage,
  TableConnection,
  Wallet,
} from "@/connection/TableConnection";
import { MAIN_TABLE } from "@/connection/tablePath";

import { STARTING_GRANT_CENTS } from "../../apiContract.ts";

/** What a game gives the table that plays it here. */
export type LocalGame<
  State extends GameState<Seat>,
  Seat extends number,
  Action extends GameAction,
  Event extends GameEvent,
  View extends { readonly seq: number },
  ClientEvent extends GameEvent,
  Reason extends string,
  Stored,
> = {
  readonly game: TableGame<
    State,
    Seat,
    Action,
    Event,
    View,
    ClientEvent,
    Reason,
    Stored
  >;
  readonly rules: State["rules"];
  /** Where the player starts. */
  readonly seat: Seat;
  readonly markerCents: number;
};

type LocalTypes<Seat, Action, View, ClientEvent, Reason> = {
  readonly seat: Seat;
  readonly action: Action;
  readonly view: View;
  readonly event: ClientEvent;
  readonly reason: Reason;
};

export type LocalTableOptions = {
  /** Where the wallet says the player's credits are while they're seated. */
  readonly table?: string;
  readonly now?: () => number;
  readonly randomInt?: RandomInt;
};

// Bound to `crypto`: Chromium throws "Illegal invocation" on an unbound
// getRandomValues, and Node doesn't, so no test would catch the loss.
const cryptoRandomInt = createRandomInt((array) =>
  crypto.getRandomValues(array),
);

export const NO_GAME_STATS: GameStats = {
  rounds: 0,
  wageredCents: 0,
  netCents: 0,
  wins: 0,
  losses: 0,
  pushes: 0,
  biggestWinCents: 0,
};

type KeptWallet = Omit<Wallet, "isBankruptToday" | "tableId">;

/** The wallet once a round counts. Every seat in it was the player's, since nobody else plays here. */
function withRound(
  wallet: KeptWallet,
  { seats }: RoundResult<number>,
): KeptWallet {
  const nets = seats.map(({ netCents }) => netCents);
  const netCents = nets.reduce((total, net) => total + net, 0);
  const netWorthCents = wallet.netWorthCents + netCents;
  const { gameStats } = wallet;
  return {
    ...wallet,
    netWorthCents,
    peakNetWorthCents: Math.max(wallet.peakNetWorthCents, netWorthCents),
    gameStats: {
      rounds: gameStats.rounds + 1,
      wageredCents: seats.reduce(
        (total, { wageredCents }) => total + wageredCents,
        gameStats.wageredCents,
      ),
      netCents: gameStats.netCents + netCents,
      wins: gameStats.wins + nets.filter((net) => net > 0).length,
      losses: gameStats.losses + nets.filter((net) => net < 0).length,
      pushes: gameStats.pushes + nets.filter((net) => net === 0).length,
      biggestWinCents: Math.max(gameStats.biggestWinCents, ...nets),
    },
  };
}

/**
 * Runs the reducer in the browser, as the table's Durable Object does on the
 * server. It sets no timers: they keep a slow player from holding up the
 * others, and this table only ever has the local player, so the reducer's
 * deadlines go unused here. The wallet, which holds the player's balance while
 * they're not seated, their debt, their net worth and their stats, lives in
 * memory until a refresh.
 */
export function createLocalTable<
  State extends GameState<Seat>,
  Seat extends number,
  Action extends GameAction,
  Event extends GameEvent,
  View extends { readonly seq: number },
  ClientEvent extends GameEvent,
  Reason extends string,
  Stored,
>({
  game,
  rules,
  seat: startingSeat,
  markerCents,
  table = MAIN_TABLE,
  now = Date.now,
  randomInt = cryptoRandomInt,
}: LocalGame<State, Seat, Action, Event, View, ClientEvent, Reason, Stored> &
  LocalTableOptions): TableConnection<
  LocalTypes<Seat, Action, View, ClientEvent, Reason>
> {
  let state = game.openTable(rules, now(), randomInt);
  const held = new Set<Seat>();
  let wallet: KeptWallet = {
    balanceCents: STARTING_GRANT_CENTS,
    debtCents: 0,
    netWorthCents: STARTING_GRANT_CENTS,
    peakNetWorthCents: STARTING_GRANT_CENTS,
    gameStats: NO_GAME_STATS,
  };
  let bankruptOn: string | null = null;
  const paidKeys = new Set<string>();
  const lentKeys = new Set<string>();
  let isClosed = false;
  const messages = createFeed<
    ServerMessage<LocalTypes<Seat, Action, View, ClientEvent, Reason>>
  >(() => ({
    kind: "snapshot",
    view: game.viewFor(state, heldSeats()),
  }));
  const wallets = createFeed(reportedWallet);
  const statuses = createFeed<ConnectionStatus>(() => "online");

  /** Nobody else sits here, so every seat taken is the player's. */
  function heldSeats(): ReadonlyArray<Seat> {
    return [...held];
  }

  function isBrokeAway(): boolean {
    return game.sitRejection(state.rules, [], wallet.balanceCents) !== null;
  }

  function today(): string {
    return new Date(now()).toISOString().slice(0, "YYYY-MM-DD".length);
  }

  function reportedWallet(): Wallet {
    return {
      ...wallet,
      isBankruptToday: bankruptOn === today(),
      tableId: heldSeats().length > 0 ? table : null,
    };
  }

  function setWallet(next: KeptWallet): void {
    wallet = next;
    wallets.tell(reportedWallet());
  }

  /**
   * A refused intent changes nothing and sends the reason. False when refused.
   * `lentCents` is what a marker adds to a seat, which is owed.
   */
  function run(intent: GameIntent<Seat, Action>, lentCents = 0): boolean {
    if (isClosed) {
      return false;
    }
    const result = game.applyIntent(state, intent, now(), randomInt);
    if (result.kind === "rejected") {
      messages.tell({ kind: "rejected", reason: result.reason });
      return false;
    }
    state = result.state;
    const changes = result.events.flatMap(
      (event) => game.walletChange(event) ?? [],
    );
    for (const { kind, seat } of changes) {
      if (kind === "buyIn") {
        held.add(seat);
      } else if (kind === "cashOut") {
        held.delete(seat);
      }
    }
    const rounds = result.events.flatMap(
      (event) => game.roundResult(event) ?? [],
    );
    // Before any listener hears of it, since one that throws ends the run.
    wallet = {
      ...rounds.reduce(withRound, wallet),
      balanceCents: changes.reduce(
        (balance, { cents }) => balance + cents,
        wallet.balanceCents,
      ),
      debtCents: wallet.debtCents + lentCents,
    };
    messages.tell({
      kind: "update",
      view: game.viewFor(state, heldSeats()),
      events: result.events.map(game.redactEvent),
    });
    // A seat left with nothing in it is reported too.
    if (changes.length > 0 || rounds.length > 0 || lentCents > 0) {
      wallets.tell(reportedWallet());
    }
    return true;
  }

  function sitDown(seat: Seat): void {
    const { balanceCents } = wallet;
    const reason = game.sitRejection(state.rules, heldSeats(), balanceCents);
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
      seat === undefined ? isBrokeAway() : game.canTakeMarker(state, seat);
    if (isClosed || !canLend) {
      return false;
    }
    lentKeys.add(key);
    if (seat !== undefined) {
      return run(
        { type: "credit", seat, amountCents: markerCents },
        markerCents,
      );
    }
    setWallet({
      ...wallet,
      balanceCents: wallet.balanceCents + markerCents,
      debtCents: wallet.debtCents + markerCents,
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
      ...wallet,
      balanceCents: balanceCents - amountCents,
      debtCents: debtCents - amountCents,
    });
    return true;
  }

  function goBankrupt(): boolean {
    if (
      isClosed ||
      heldSeats().length > 0 ||
      !isBrokeAway() ||
      wallet.debtCents === 0 ||
      bankruptOn === today()
    ) {
      return false;
    }
    bankruptOn = today();
    const balanceCents = wallet.balanceCents + STARTING_GRANT_CENTS;
    setWallet({
      ...wallet,
      balanceCents,
      debtCents: 0,
      netWorthCents: balanceCents,
      peakNetWorthCents: Math.max(wallet.peakNetWorthCents, balanceCents),
    });
    return true;
  }

  sitDown(startingSeat);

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
