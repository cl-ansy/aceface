import type {
  PlayerAction,
  ServerMessage,
  TableView,
} from "@aceface/engine/blackjack";

/** The messages that carry the table's view, which are the ones the timeline plays. */
export type TableMessage = Extract<ServerMessage, { view: TableView }>;

export type TableListener = (message: ServerMessage) => void;

export type DebtListener = (debtCents: number) => void;

export interface TableConnection {
  send(action: PlayerAction): void;
  subscribe(listener: TableListener): () => void;
  /** Asks for a marker. A seat that isn't broke gets nothing. */
  takeMarker(): void;
  /** What the player owes in markers: once on subscribing, then on every change. */
  subscribeDebt(listener: DebtListener): () => void;
  close(): void;
}
