import type { PlayerAction } from "@game/blackjack/intents";
import type { TableView } from "@game/protocol";

export type TableMessage =
  | { kind: "snapshot"; view: TableView }
  | { kind: "update"; view: TableView; events: ReadonlyArray<never> };

export type TableListener = (message: TableMessage) => void;

export interface TableConnection {
  send(action: PlayerAction): void;
  subscribe(listener: TableListener): () => void;
  close(): void;
}
