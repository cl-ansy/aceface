import { createStore } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";

import { lobbyTable, lobbyView } from "@/connection/testing/fakeLobby";
import { createTableLookup } from "@/navigation/tableStanding";
import { lobbyStoppedAtom, lobbyViewAtom, seatTableAtom } from "@/state/lobby";

const LOBBY = "K7M2QX";
const TABLE = "K7M2QX-blackjack-1";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("looking up a lobby's table", () => {
  it("finds one the lobby lists", async () => {
    const store = createStore();
    store.set(lobbyViewAtom, lobbyView(LOBBY));

    expect(await createTableLookup(store)(TABLE)).toEqual({
      kind: "found",
      code: TABLE,
    });
  });

  it("misses one it doesn't list", async () => {
    const store = createStore();
    store.set(lobbyViewAtom, lobbyView(LOBBY, { tables: [] }));

    expect(await createTableLookup(store)(TABLE)).toEqual({ kind: "missing" });
  });

  it("finds a closing one only with your money there", async () => {
    const store = createStore();
    store.set(
      lobbyViewAtom,
      lobbyView(LOBBY, { tables: [lobbyTable(TABLE, { isClosing: true })] }),
    );
    const lookUp = createTableLookup(store);
    const before = await lookUp(TABLE);

    store.set(seatTableAtom, TABLE);

    expect([before.kind, (await lookUp(TABLE)).kind]).toEqual([
      "missing",
      "found",
    ]);
  });

  it.each([
    ["finds one in a lobby that's full to you now", "lobbyFull", "found"],
    ["misses one in a lobby that's gone", "lobbyGone", "missing"],
  ] as const)("%s", async (_name, stopped, kind) => {
    const store = createStore();
    store.set(lobbyStoppedAtom, stopped);

    expect((await createTableLookup(store)(TABLE)).kind).toBe(kind);
  });

  it("can't tell before the lobby has said", async () => {
    expect(await createTableLookup(createStore())(TABLE)).toEqual({
      kind: "failed",
      reason: "noAnswer",
    });
  });
});

it("asks the server about a table with a code", async () => {
  vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));

  expect(await createTableLookup(createStore())("ABC234")).toEqual({
    kind: "missing",
  });
});
