import type {
  GameAction,
  GameEvent,
  GameServerMessage,
  HostRefusal,
  ReportedWallet,
  Stamped,
} from "@aceface/engine";

/** What a connection carries for the game played at its table. */
export type GameTypes = {
  readonly seat: number;
  readonly action: GameAction;
  readonly view: { readonly seq: number };
  readonly event: GameEvent;
  readonly reason: string;
};

type HostMessage<Game extends GameTypes> = GameServerMessage<
  Game["view"],
  Game["event"],
  Game["reason"] | HostRefusal
>;

/** The messages that carry the table's view, which are the ones the timeline plays. */
export type TableMessage<Game extends GameTypes> = Extract<
  HostMessage<Game>,
  { view: Game["view"] }
> & {
  /** How far this page's clock is ahead of the table's. Left out where they're one clock. */
  readonly aheadMs?: number;
};

export type ServerMessage<Game extends GameTypes> =
  Exclude<HostMessage<Game>, { view: Game["view"] }> | TableMessage<Game>;

export type TableListener<Game extends GameTypes> = (
  message: ServerMessage<Game>,
) => void;

/** What the player has away from the table, which sitting moves to the seat, what they owe in markers, what they're worth and how they've done at the table's game. */
export type Wallet = ReportedWallet;

export type WalletListener = (wallet: Wallet) => void;

/** Who's in each taken seat, by seat number. */
export type SeatNames = ReadonlyMap<
  number,
  {
    readonly name: string;
    /** How many rounds of the table's game they've played. Left out for a guest and for a player with none. */
    readonly rounds?: number;
  }
>;

export type NamesListener = (names: SeatNames) => void;

/** Why a lobby won't have you: it has all the people it takes, or there's none with its code, any more or ever. Asking again can change either. */
export type LobbyRefusal = "lobbyFull" | "lobbyGone";

/**
 * The statuses that stay as they are until `reconnect`: the table has all the
 * viewers it takes, no table has the page's code, the player opened it in
 * another tab, Turnstile didn't pass them, their browser has no Web Locks or
 * doesn't keep cookies, they signed out of an account they can sign in to
 * again, or an admin banned them or took them out of their seat.
 */
export type StoppedStatus =
  | LobbyRefusal
  | "tableFull"
  | "tableMissing"
  | "openedElsewhere"
  | "checkFailed"
  | "unsupportedBrowser"
  | "signedOut"
  | "banned"
  | "removed";

const STOPPED_STATUSES = {
  lobbyFull: true,
  lobbyGone: true,
  tableFull: true,
  tableMissing: true,
  openedElsewhere: true,
  checkFailed: true,
  unsupportedBrowser: true,
  signedOut: true,
  banned: true,
  removed: true,
} satisfies Record<StoppedStatus, true>;

/** How the player's link to the table stands. */
export type ConnectionStatus =
  "connecting" | "online" | "reconnecting" | StoppedStatus;

export function isStopped(status: ConnectionStatus): status is StoppedStatus {
  return Object.hasOwn(STOPPED_STATUSES, status);
}

export function isLobbyRefusal(status: string | null): status is LobbyRefusal {
  return status === "lobbyFull" || status === "lobbyGone";
}

export type StatusListener = (status: ConnectionStatus) => void;

export interface TableConnection<Game extends GameTypes> {
  /** Whether the table acts when a view's deadline runs out. Without it there's no time to count down. */
  readonly hasTimeLimits: boolean;
  /** Asks to sit down with everything in the player's wallet. */
  sit(seat: Game["seat"]): void;
  send(seat: Game["seat"], action: Game["action"]): void;
  subscribe(listener: TableListener<Game>): () => void;
  /**
   * Asks for a marker, only while broke. Whether it was lent, or a rejection
   * when there's no telling. The credits come as messages: an update for a
   * seat, and the wallet with none. `key` is a UUID, and asking again with the
   * same one never lends twice. A session that has ended rejects with a
   * `SessionEndedError`, here and in `repayDebt` and `declareBankruptcy`.
   */
  takeMarker(key: string): Promise<boolean>;
  /**
   * The player's wallet: once on subscribing, if it's known, then whenever the
   * balance or the debt changes and after each round they had a bet in, which
   * can be before the scene has shown how it went. It can also come unchanged,
   * or with only `isBankruptToday` turned false.
   */
  subscribeWallet(listener: WalletListener): () => void;
  /** The names of everyone seated: once on subscribing, if the table has said, then each time it does. */
  subscribeNames(listener: NamesListener): () => void;
  /**
   * Pays back debt from the wallet, so only with no seat. Whether it went
   * through, or a rejection when there's no telling. `key` is a UUID, and
   * asking again with the same one never pays twice.
   */
  repayDebt(amountCents: number, key: string): Promise<boolean>;
  /**
   * Clears the debt and adds the starting credits to the balance, only while
   * broke with no seat. Whether it went through, or a rejection when there's no
   * telling.
   */
  declareBankruptcy(): Promise<boolean>;
  /** How the connection stands: once on subscribing, then on every change. */
  subscribeStatus(listener: StatusListener): () => void;
  /** Tries again after a status that waits for it. Does nothing otherwise. */
  reconnect(): void;
  close(): void;
}

/** What a game gives the connection that plays it. */
export type ConnectedGame<Game extends GameTypes> = {
  /**
   * The message with the times in its view and its events moved from the
   * table's clock onto this page's, which is `aheadMs` ahead of it. When a
   * round ended stays on the table's, since that's what tells it from another.
   */
  readonly onOwnClock: (
    message: Stamped<TableMessage<Game>>,
    aheadMs: number,
  ) => TableMessage<Game>;
  /** The game played in the browser, at the table the page is for. */
  readonly openLocal: (table: string) => TableConnection<Game>;
};
