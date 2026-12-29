import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { createLobbyConnection } from "@/connection/createLobbyConnection";
import { latestSocket, stubWebSocket } from "@/connection/testing/fakeSocket";
import { fakeWindow } from "@/connection/testing/fakeWindow";
import type { GuestSession } from "@/session/guestSession";

const SIGNED_IN: GuestSession = {
  signIn: () => Promise.resolve("signedIn"),
  close: vi.fn(),
};

beforeEach(() => {
  stubWebSocket();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([
  ["https://gambaly.com", "wss://gambaly.com/lobby/socket"],
  ["http://localhost:5173", "ws://localhost:5173/lobby/socket"],
])("connects to a lobby at %s", async (origin, socketUrl) => {
  vi.stubEnv("VITE_TABLE_CONNECTION", undefined);
  const lobby = createLobbyConnection(fakeWindow(origin).win, SIGNED_IN);

  lobby?.enter(null);

  await vi.waitFor(() => {
    expect(latestSocket().url).toBe(socketUrl);
  });
  lobby?.close();
});

it("makes none for a page that plays in the browser", () => {
  vi.stubEnv("VITE_TABLE_CONNECTION", "local");

  expect(
    createLobbyConnection(fakeWindow("https://gambaly.com").win, SIGNED_IN),
  ).toBeNull();
});
