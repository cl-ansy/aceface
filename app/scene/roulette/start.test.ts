import { createStore } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { ServerAccess } from "@/connection/createTableConnection";
import { latestSocket, stubWebSocket } from "@/connection/testing/fakeSocket";
import { fakeWindow } from "@/connection/testing/fakeWindow";
import { ROULETTE_TABLE } from "@/connection/tablePath";
import { startRoulette } from "@/scene/roulette/start";
import { rouletteTimelineAtom } from "@/state/rouletteAtoms";

const ACCESS: ServerAccess = {
  session: { signIn: () => Promise.resolve("signedIn") },
  lookUp: (table) => Promise.resolve({ kind: "found", code: table }),
};

beforeEach(() => {
  vi.useFakeTimers();
  stubWebSocket();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A table whose socket has just opened. */
async function openTable() {
  const { win, listenerCount } = fakeWindow("https://gambaly.com");
  const store = createStore();
  const leave = startRoulette(store, win, ROULETTE_TABLE, ACCESS);
  await vi.waitFor(() => latestSocket());
  const socket = latestSocket();
  socket.open();
  return { store, leave, listenerCount, socket };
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

  expect([before, listenerCount()]).toEqual([5, 0]);
});

it("lands everything at once until its scene is there", async () => {
  const { store } = await openTable();

  expect(store.get(rouletteTimelineAtom)?.isInstant()).toBe(true);
});
