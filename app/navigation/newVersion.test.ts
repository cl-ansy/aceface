import { createStore } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { watchForNewVersion } from "@/navigation/newVersion";
import { lobbyStatusAtom } from "@/state/lobby";
import { connectionStatusAtom } from "@/state/table";

const SCRIPT_URL = "https://gambaly.com/assets/index-R0Cq1kkQ.js";
const SAME_PAGE = '<script src="/assets/index-R0Cq1kkQ.js"></script>';
const NEW_PAGE = '<script src="/assets/index-C7p_W0SE.js"></script>';

const fetchStub = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchStub.mockReset();
  vi.stubGlobal("fetch", fetchStub);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A page whose table comes online once for each of these answers. */
async function pageAfter(...answers: ReadonlyArray<() => Promise<Response>>) {
  const store = createStore();
  const isNewVersionOut = watchForNewVersion(store, SCRIPT_URL);
  for (const answer of answers) {
    fetchStub.mockImplementationOnce(answer);
    store.set(connectionStatusAtom, "reconnecting");
    store.set(connectionStatusAtom, "online");
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  }
  return isNewVersionOut();
}

it("is out once the page no longer has this script", async () => {
  expect(await pageAfter(async () => new Response(NEW_PAGE))).toBe(true);
});

it("is looked for once the lobby is back too", async () => {
  const store = createStore();
  const isNewVersionOut = watchForNewVersion(store, SCRIPT_URL);
  fetchStub.mockImplementation(async () => new Response(NEW_PAGE));

  store.set(lobbyStatusAtom, "online");
  await new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

  expect(isNewVersionOut()).toBe(true);
});

it("isn't out while the page still has it", async () => {
  expect(await pageAfter(async () => new Response(SAME_PAGE))).toBe(false);
});

it("isn't out for want of an answer", async () => {
  expect(
    await pageAfter(() => Promise.reject(new TypeError("Failed to fetch"))),
  ).toBe(false);
});

it("isn't out for an error's page", async () => {
  expect(
    await pageAfter(async () => new Response("Bad gateway", { status: 502 })),
  ).toBe(false);
});

it("is found on a later look", async () => {
  expect(
    await pageAfter(
      async () => new Response(SAME_PAGE),
      async () => new Response(NEW_PAGE),
    ),
  ).toBe(true);
});
