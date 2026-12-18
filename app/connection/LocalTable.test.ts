import { describe, expect, it, vi } from "vitest";

import { createLocalTable, INITIAL_VIEW } from "@/connection/LocalTable";
import type { TableMessage } from "@/connection/TableConnection";

const flushMicrotasks = () => Promise.resolve();

describe("createLocalTable", () => {
  it("sends a snapshot as the first message", async () => {
    const table = createLocalTable();
    const listener = vi.fn<(message: TableMessage) => void>();

    table.subscribe(listener);
    await flushMicrotasks();

    expect(listener).toHaveBeenCalledWith({
      kind: "snapshot",
      view: INITIAL_VIEW,
    });
  });

  it("adds a card to the local seat on hit", async () => {
    const table = createLocalTable();
    const listener = vi.fn<(message: TableMessage) => void>();
    table.subscribe(listener);
    await flushMicrotasks();

    table.send({ type: "hit" });
    await flushMicrotasks();

    expect(listener).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: "update",
        view: expect.objectContaining({
          players: expect.objectContaining({
            3: expect.objectContaining({
              hand: { 0: "HA", 1: "HQ", 2: "S3" },
            }),
          }),
        }),
      }),
    );
  });

  it("sends no update on stand", async () => {
    const table = createLocalTable();
    const listener = vi.fn<(message: TableMessage) => void>();
    table.subscribe(listener);
    await flushMicrotasks();

    table.send({ type: "stand" });
    await flushMicrotasks();

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("delivers messages asynchronously", () => {
    const table = createLocalTable();
    const listener = vi.fn<(message: TableMessage) => void>();

    table.subscribe(listener);

    expect(listener).not.toHaveBeenCalled();
  });

  it("stops delivery after unsubscribe", async () => {
    const table = createLocalTable();
    const listener = vi.fn<(message: TableMessage) => void>();
    const unsubscribe = table.subscribe(listener);

    unsubscribe();
    table.send({ type: "hit" });
    await flushMicrotasks();

    expect(listener).not.toHaveBeenCalled();
  });

  it("stops delivery after close", async () => {
    const table = createLocalTable();
    const listener = vi.fn<(message: TableMessage) => void>();
    table.subscribe(listener);

    table.close();
    table.send({ type: "hit" });
    await flushMicrotasks();

    expect(listener).not.toHaveBeenCalled();
  });
});
