import type {
  PlayerAction,
  ClientEvent,
  TableView,
} from "@aceface/engine/blackjack";

export type TableMessage =
  | { kind: "snapshot"; view: TableView }
  | { kind: "update"; view: TableView; events: ReadonlyArray<ClientEvent> };

export type TableListener = (message: TableMessage) => void;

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
