import type {
  PlayerAction,
  ClientEvent,
  TableView,
} from "@aceface/engine/blackjack";

export type TableMessage =
  | { kind: "snapshot"; view: TableView }
  | { kind: "update"; view: TableView; events: ReadonlyArray<ClientEvent> };

export type TableListener = (message: TableMessage) => void;

export interface TableConnection {
  send(action: PlayerAction): void;
  subscribe(listener: TableListener): () => void;
  close(): void;
}
