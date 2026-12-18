import type { TableEvent, TableIntent, TableView } from "@game/protocol";

export type TableMessage =
  | { kind: "snapshot"; view: TableView }
  | { kind: "update"; view: TableView; events: ReadonlyArray<TableEvent> };

export type TableListener = (message: TableMessage) => void;

export interface TableConnection {
  send(intent: TableIntent): void;
  subscribe(listener: TableListener): () => void;
  close(): void;
}
