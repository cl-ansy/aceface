// @vitest-environment happy-dom
import { createStore } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { latestSocket, stubWebSocket } from "@/connection/testing/fakeSocket";
import { fakeWindow } from "@/connection/testing/fakeWindow";
import { MAIN_TABLE } from "@/connection/tablePath";
import { startBlackjack } from "@/scene/blackjack/start";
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
  const leave = startBlackjack(createStore(), win, MAIN_TABLE, vi.fn());
  await vi.waitFor(() => latestSocket());
  const socket = latestSocket();
  socket.open();
  return { leave, listenerCount, socket };
}

/** A table whose visitor has no session yet, up to Turnstile's box. */
async function openTableSigningIn() {
  vi.stubGlobal("fetch", async () => new Response(null, { status: 401 }));
  vi.stubGlobal("turnstile", { render: () => "widget-1", remove: vi.fn() });
  const { win } = fakeWindow("https://gambaly.com");
  const leave = startBlackjack(createStore(), win, MAIN_TABLE, vi.fn());
  await vi.waitFor(() => {
    expect(turnstileBox()).not.toBeNull();
  });
  return leave;
}

function turnstileBox(): Element | null {
  return document.querySelector("[role=dialog]");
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

it("takes Turnstile's box away when it's left during a sign-in", async () => {
  const leave = await openTableSigningIn();

  leave();
  await vi.advanceTimersByTimeAsync(0);

  expect(turnstileBox()).toBeNull();
});

it("leaves no timer behind when it's left during a sign-in", async () => {
  const leave = await openTableSigningIn();

  leave();
  await vi.advanceTimersByTimeAsync(0);

  expect(vi.getTimerCount()).toBe(0);
});

it("stops listening to the page", async () => {
  const { leave, listenerCount } = await openTable();
  const before = listenerCount();

  leave();

  expect([before, listenerCount()]).toEqual([5, 0]);
});
