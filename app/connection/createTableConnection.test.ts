import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ServerMessage } from "@aceface/engine/blackjack";

import { createTableConnection } from "@/connection/createTableConnection";
import { createLocalTable } from "@/connection/LocalTable";
import type { TableConnection } from "@/connection/TableConnection";
import { FakeDocument } from "@/connection/testing/fakeDocument";
import { latestSocket, stubWebSocket } from "@/connection/testing/fakeSocket";
import type { Account } from "@/session/account";

async function firstMessage(
  connection: TableConnection,
): Promise<ServerMessage | undefined> {
  const listener = vi.fn<(message: ServerMessage) => void>();
  connection.subscribe(listener);
  await Promise.resolve();
  return listener.mock.calls[0]?.[0];
}

const onAccount = vi.fn<(account: Account | null) => void>();

function windowAt(origin: string) {
  const { hostname } = new URL(origin);
  return Object.assign(new EventTarget(), {
    document: new FakeDocument(),
    location: { hostname, origin },
  });
}

describe("createTableConnection", () => {
  beforeEach(() => {
    stubWebSocket();
    vi.stubGlobal("fetch", () =>
      Promise.resolve(
        Response.json({
          user: { id: "ada", email: null, isEmailConfirmed: false },
        }),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([
    ["https://gambaly.com", "wss://gambaly.com/table/main/socket"],
    ["http://localhost:5173", "ws://localhost:5173/table/main/socket"],
  ])("plays at %s's table by default", async (origin, socketUrl) => {
    vi.stubEnv("VITE_TABLE_CONNECTION", undefined);

    const connection = createTableConnection(windowAt(origin), onAccount);

    await vi.waitFor(() => {
      expect(latestSocket().url).toBe(socketUrl);
    });
    connection.close();
  });

  it("creates a local table when VITE_TABLE_CONNECTION is local", async () => {
    vi.stubEnv("VITE_TABLE_CONNECTION", "local");

    const message = await firstMessage(
      createTableConnection(windowAt("https://gambaly.com"), onAccount),
    );

    expect(message).toEqual(await firstMessage(createLocalTable()));
  });

  it("throws on an unknown connection kind", () => {
    vi.stubEnv("VITE_TABLE_CONNECTION", "carrierPigeon");

    expect(() =>
      createTableConnection(windowAt("https://gambaly.com"), onAccount),
    ).toThrow("Unknown VITE_TABLE_CONNECTION: carrierPigeon");
  });
});
