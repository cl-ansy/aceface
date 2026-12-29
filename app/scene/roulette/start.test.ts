import { createStore } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { latestSocket, stubWebSocket } from "@/connection/testing/fakeSocket";
import { fakeWindow } from "@/connection/testing/fakeWindow";
import { ROULETTE_TABLE } from "@/connection/tablePath";
import { startRoulette } from "@/scene/roulette/start";
import type { Account } from "@/session/account";

const GUEST: Account = {
  id: "ada",
  email: null,
  name: "Guest 4821",
  canPickName: false,
};

beforeEach(() => {
  vi.useFakeTimers();
  stubWebSocket();
  vi.stubGlobal("fetch", async () =>
    Response.json({ user: GUEST, tableId: null }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A table whose socket has just opened. */
async function openTable() {
  const { win, listenerCount } = fakeWindow("https://gambaly.com");
  const leave = startRoulette(createStore(), win, ROULETTE_TABLE, vi.fn());
  await vi.waitFor(() => latestSocket());
  const socket = latestSocket();
  socket.open();
  return { leave, listenerCount, socket };
}

it("closes its socket when it's left", async () => {
  const { leave, socket } = await openTable();

  leave();

  expect(socket.readyState).toBe(WebSocket.CLOSING);
});

it("leaves no timer behind", async () => {
  const { leave } = await openTable();

  leave();

  expect(vi.getTimerCount()).toBe(0);
});

it("stops listening to the page", async () => {
  const { leave, listenerCount } = await openTable();
  const before = listenerCount();

  leave();

  expect([before, listenerCount()]).toEqual([4, 0]);
});
