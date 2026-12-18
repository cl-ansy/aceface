import { createStore } from "jotai";
import { describe, expect, it, vi } from "vitest";

import { createLocalTable, INITIAL_VIEW } from "@/connection/LocalTable";
import type { TableConnection } from "@/connection/TableConnection";
import {
  bindTableConnection,
  sendIntentAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";

describe("bindTableConnection", () => {
  it("writes the snapshot view into the store", async () => {
    const store = createStore();

    bindTableConnection(store, createLocalTable());
    await Promise.resolve();

    expect(store.get(tableViewAtom)).toEqual(INITIAL_VIEW);
  });

  it("forwards intents from sendIntentAtom to the connection", () => {
    const store = createStore();
    const connection: TableConnection = {
      send: vi.fn(),
      subscribe: () => () => undefined,
      close: vi.fn(),
    };
    bindTableConnection(store, connection);

    store.set(sendIntentAtom, { type: "hit" });

    expect(connection.send).toHaveBeenCalledWith({ type: "hit" });
  });
});
