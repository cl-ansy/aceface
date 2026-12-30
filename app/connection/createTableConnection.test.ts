import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ServerMessage } from "@aceface/engine/blackjack";

import { createTableConnection } from "@/connection/createTableConnection";
import type { ServerAccess } from "@/connection/createTableConnection";
import { connectedBlackjack, localBlackjack } from "@/connection/blackjack";
import type { TableConnection } from "@/connection/blackjack";
import { createLocalTable } from "@/connection/LocalTable";
import { connectedRoulette, localRoulette } from "@/connection/roulette";
import { latestSocket, stubWebSocket } from "@/connection/testing/fakeSocket";
import { fakeWindow } from "@/connection/testing/fakeWindow";
import { MAIN_TABLE, ROULETTE_TABLE } from "@/connection/tablePath";
import { stubLocalStorage } from "@/lib/testing/fakeStorage";
import { createGuestSession } from "@/session/guestSession";

async function firstMessage(
  connection: TableConnection,
): Promise<ServerMessage | undefined> {
  const listener = vi.fn<(message: ServerMessage) => void>();
  connection.subscribe(listener);
  await Promise.resolve();
  return listener.mock.calls[0]?.[0];
}

const GUEST = {
  id: "ada",
  email: null,
  name: "Guest 4821",
  canPickName: false,
};
const ACCESS: ServerAccess = {
  session: { signIn: () => Promise.resolve("signedIn") },
  lookUp: (table) => Promise.resolve({ kind: "found", code: table }),
};

describe("createTableConnection", () => {
  beforeEach(() => {
    stubWebSocket();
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
      ACCESS,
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
      ACCESS,
    );

    await vi.waitFor(() => {
      expect(latestSocket().url).toBe("wss://gambaly.com/table/ABC234/socket");
    });
    connection.close();
  });

  it("stops at a table that's missing", async () => {
    const connection = createTableConnection(
      fakeWindow("https://gambaly.com").win,
      "ABC234",
      connectedBlackjack,
      { ...ACCESS, lookUp: () => Promise.resolve({ kind: "missing" }) },
    );
    const onStatus = vi.fn();

    connection.subscribeStatus(onStatus);

    await vi.waitFor(() => {
      expect(onStatus).toHaveBeenLastCalledWith("tableMissing");
    });
    connection.close();
  });

  it("leaves a sign-in under way for the next table when it closes", async () => {
    let guestCount = 0;
    stubLocalStorage();
    vi.stubGlobal("fetch", async (path: string) => {
      if (path !== "/api/me") {
        guestCount += 1;
        return new Response();
      }
      return guestCount === 0
        ? new Response(null, { status: 401 })
        : Response.json({ user: GUEST, tableId: null, balanceCents: 0 });
    });
    const { promise: token, resolve } = Promise.withResolvers<string>();
    const requestToken = vi.fn(() => token);
    const access = {
      ...ACCESS,
      session: createGuestSession(requestToken, vi.fn()),
    };
    const { win } = fakeWindow("https://gambaly.com");
    const open = (table: string) =>
      createTableConnection(win, table, connectedBlackjack, access);
    const left = open(MAIN_TABLE);
    await vi.waitFor(() => {
      expect(requestToken).toHaveBeenCalledOnce();
    });

    left.close();
    const next = open("ABC234");
    resolve("the-token");

    await vi.waitFor(() => {
      expect(latestSocket().url).toContain("/table/ABC234/socket");
    });
    expect({ guestCount, asked: requestToken.mock.calls.length }).toEqual({
      guestCount: 1,
      asked: 1,
    });
    next.close();
  });

  it("creates a local table when VITE_TABLE_CONNECTION is local", async () => {
    vi.stubEnv("VITE_TABLE_CONNECTION", "local");

    const message = await firstMessage(
      createTableConnection(
        fakeWindow("https://gambaly.com").win,
        MAIN_TABLE,
        connectedBlackjack,
        ACCESS,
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
      ACCESS,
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
        ACCESS,
      ),
    ).toThrow("Unknown VITE_TABLE_CONNECTION: carrierPigeon");
  });
});
