import type {
  PlayerAction,
  SeatNumber,
  ServerMessage,
  TableView,
} from "@aceface/engine/blackjack";

/** The messages that carry the table's view, which are the ones the timeline plays. */
export type TableMessage = Extract<ServerMessage, { view: TableView }>;

export type TableListener = (message: ServerMessage) => void;

/** What the player has away from the table: nothing while they're seated, since it's all at the seat, and what they owe in markers. */
export type Wallet = {
  readonly balanceCents: number;
  readonly debtCents: number;
};

export type WalletListener = (wallet: Wallet) => void;

export interface TableConnection {
  /** Asks to sit down with the player's whole balance. */
  sit(seat: SeatNumber): void;
  send(seat: SeatNumber, action: PlayerAction): void;
  subscribe(listener: TableListener): () => void;
  /** Asks for a marker. A player who isn't broke gets nothing. */
  takeMarker(): void;
  /** The player's wallet: once on subscribing, then on every change. */
  subscribeWallet(listener: WalletListener): () => void;
  close(): void;
}
