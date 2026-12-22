import { afterEach, describe, expect, it, vi } from "vitest";

import type { ServerMessage } from "@aceface/engine/blackjack";

import { createTableConnection } from "@/connection/createTableConnection";
import { createLocalTable } from "@/connection/LocalTable";
import type { TableConnection } from "@/connection/TableConnection";

async function firstMessage(
  connection: TableConnection,
): Promise<ServerMessage | undefined> {
  const listener = vi.fn<(message: ServerMessage) => void>();
  connection.subscribe(listener);
  await Promise.resolve();
  return listener.mock.calls[0]?.[0];
}

describe("createTableConnection", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("creates a local table when VITE_TABLE_CONNECTION is unset", async () => {
    vi.stubEnv("VITE_TABLE_CONNECTION", undefined);

    const message = await firstMessage(createTableConnection());

    expect(message).toEqual(await firstMessage(createLocalTable()));
  });

  it("throws on an unknown connection kind", () => {
    vi.stubEnv("VITE_TABLE_CONNECTION", "remote");

    expect(() => createTableConnection()).toThrow(
      "Unknown VITE_TABLE_CONNECTION: remote",
    );
  });
});
