import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ServerMessage } from "@aceface/engine/blackjack";

import { createTableConnection } from "@/connection/createTableConnection";
import { connectedBlackjack, localBlackjack } from "@/connection/blackjack";
import type { TableConnection } from "@/connection/blackjack";
import { createLocalTable } from "@/connection/LocalTable";
import { connectedRoulette, localRoulette } from "@/connection/roulette";
import { latestSocket, stubWebSocket } from "@/connection/testing/fakeSocket";
import { fakeWindow } from "@/connection/testing/fakeWindow";
import { MAIN_TABLE, ROULETTE_TABLE } from "@/connection/tablePath";
import { stubLocalStorage } from "@/lib/testing/fakeStorage";
import { announceAccountChange } from "@/session/account";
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
const GUEST: Account = {
  id: "ada",
  email: null,
  name: "Guest 4821",
  canPickName: false,
};

describe("createTableConnection", () => {
  beforeEach(() => {
    stubWebSocket();
    vi.stubGlobal("fetch", (path: string) =>
      Promise.resolve(
        Response.json(
          path.startsWith("/api/tables")
            ? { code: "ABC234" }
            : { user: GUEST, tableId: null },
        ),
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
  ])("plays at %s by default", async (origin, socketUrl) => {
    vi.stubEnv("VITE_TABLE_CONNECTION", undefined);

    const connection = createTableConnection(
      fakeWindow(origin).win,
      MAIN_TABLE,
      connectedBlackjack,
      onAccount,
    );

    await vi.waitFor(() => {
      expect(latestSocket().url).toBe(socketUrl);
    });
    connection.close();
  });

  it("plays at a table with a code", async () => {
    const connection = createTableConnection(
      fakeWindow("https://gambaly.com").win,
      "ABC234",
      connectedBlackjack,
      onAccount,
    );

    await vi.waitFor(() => {
      expect(latestSocket().url).toBe("wss://gambaly.com/table/ABC234/socket");
    });
    connection.close();
  });

  it("asks the server nothing about main", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const connection = createTableConnection(
      fakeWindow("https://gambaly.com").win,
      MAIN_TABLE,
      connectedBlackjack,
      onAccount,
    );

    await vi.waitFor(() => {
      expect(latestSocket().url).toContain("/table/main/socket");
    });

    expect(fetchSpy.mock.calls.map(([path]) => path)).toEqual(["/api/me"]);
    connection.close();
  });

  it("asks the server nothing about the roulette table", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const connection = createTableConnection(
      fakeWindow("https://gambaly.com").win,
      ROULETTE_TABLE,
      connectedRoulette,
      onAccount,
    );

    await vi.waitFor(() => {
      expect(latestSocket().url).toContain("/table/roulette/socket");
    });

    expect(fetchSpy.mock.calls.map(([path]) => path)).toEqual(["/api/me"]);
    connection.close();
  });

  it("stops waiting for Turnstile once another tab makes the guest", async () => {
    const script = Object.assign(new EventTarget(), { remove: vi.fn() });
    const addScript = vi.fn<(element: unknown) => void>();
    stubLocalStorage();
    vi.stubGlobal("window", {});
    vi.stubGlobal("document", {
      head: { append: addScript },
      createElement: () => script,
    });
    vi.stubGlobal("fetch", async () => new Response(null, { status: 401 }));
    const connection = createTableConnection(
      fakeWindow("https://gambaly.com").win,
      MAIN_TABLE,
      connectedBlackjack,
      onAccount,
    );
    await vi.waitFor(() => {
      expect(addScript).toHaveBeenCalledOnce();
    });

    vi.stubGlobal("fetch", async () =>
      Response.json({ user: GUEST, tableId: null }),
    );
    announceAccountChange();

    await vi.waitFor(() => {
      expect(latestSocket().url).toContain("/table/main/socket");
    });
    connection.close();
    script.dispatchEvent(new Event("error"));
  });

  it("creates a local table when VITE_TABLE_CONNECTION is local", async () => {
    vi.stubEnv("VITE_TABLE_CONNECTION", "local");

    const message = await firstMessage(
      createTableConnection(
        fakeWindow("https://gambaly.com").win,
        MAIN_TABLE,
        connectedBlackjack,
        onAccount,
      ),
    );

    expect(message).toEqual(
      await firstMessage(createLocalTable(localBlackjack())),
    );
  });

  it("creates a local roulette table", async () => {
    vi.stubEnv("VITE_TABLE_CONNECTION", "local");
    const connection = createTableConnection(
      fakeWindow("https://gambaly.com").win,
      ROULETTE_TABLE,
      connectedRoulette,
      onAccount,
    );
    const onMessage = vi.fn();
    const onWallet = vi.fn();
    connection.subscribe(onMessage);
    connection.subscribeWallet(onWallet);
    await Promise.resolve();

    expect([onMessage.mock.calls[0]?.[0], onWallet.mock.calls[0]?.[0]]).toEqual(
      [
        expect.objectContaining({
          view: expect.objectContaining({ rules: localRoulette().rules }),
        }),
        expect.objectContaining({ tableId: "roulette" }),
      ],
    );
  });

  it("throws on an unknown connection kind", () => {
    vi.stubEnv("VITE_TABLE_CONNECTION", "carrierPigeon");

    expect(() =>
      createTableConnection(
        fakeWindow("https://gambaly.com").win,
        MAIN_TABLE,
        connectedBlackjack,
        onAccount,
      ),
    ).toThrow("Unknown VITE_TABLE_CONNECTION: carrierPigeon");
  });
});
