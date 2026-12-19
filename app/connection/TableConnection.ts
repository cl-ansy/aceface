import type { PlayerAction } from "@game/blackjack/intents";
import type { ClientEvent, TableView } from "@game/blackjack/view";

export type TableMessage =
  | { kind: "snapshot"; view: TableView }
  | { kind: "update"; view: TableView; events: ReadonlyArray<ClientEvent> };

export type TableListener = (message: TableMessage) => void;

export interface TableConnection {
  send(action: PlayerAction): void;
  subscribe(listener: TableListener): () => void;
  close(): void;
}
