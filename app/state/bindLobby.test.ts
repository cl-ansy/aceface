import { createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  fakeLobby,
  lobbyTable,
  lobbyView,
} from "@/connection/testing/fakeLobby";
import { bindLobby } from "@/state/bindLobby";
import { lobbyBalanceCentsAtom, seatTableAtom } from "@/state/lobby";
import { currentTableAtom } from "@/state/table";

const LOBBY = "K7M2QX";
const TABLE = "K7M2QX-blackjack-1";
const OTHER_TABLE = "K7M2QX-roulette-1";
/** Longer than the page waits before it asks. */
const ASKED_BY_MS = 5000;
const BALANCE_CENTS = 123_400;

const askedServer = vi.fn<(path: string) => void>();

beforeEach(() => {
  vi.useFakeTimers();
  askedServer.mockReset();
  vi.stubGlobal("fetch", async (path: string) => {
    askedServer(path);
    return Response.json({
      user: { id: "a", email: null, name: "Guest 4821", canPickName: false },
      tableId: null,
      balanceCents: BALANCE_CENTS,
    });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function withSeats(table: string, count: number) {
  const other = table === TABLE ? OTHER_TABLE : TABLE;
  return lobbyView(LOBBY, {
    tables: [
      lobbyTable(other),
      lobbyTable(table, {
        taken: Array.from({ length: count }, (_, index) => ({
          seat: index + 1,
          name: `Guest ${4821 + index}`,
          betCents: 0,
        })),
      }),
    ],
  });
}

/** You have credits at the blackjack table and are at `currentTable`, or in the lobby for null. */
function withCreditsAtTable(currentTable: string | null = null) {
  const store = createStore();
  const lobby = fakeLobby();
  bindLobby(store, lobby.connection);
  store.set(currentTableAtom, currentTable);
  store.set(seatTableAtom, TABLE);
  return { store, ...lobby };
}

describe("a seat freed at the table with your credits", () => {
  it("has the page ask where they are", async () => {
    const { store, send } = withCreditsAtTable();
    send(withSeats(TABLE, 2));

    send(withSeats(TABLE, 1));
    await vi.advanceTimersByTimeAsync(ASKED_BY_MS);

    expect(store.get(seatTableAtom)).toBeNull();
  });

  it("brings the lobby's balance back", async () => {
    const { store, send } = withCreditsAtTable();
    send(withSeats(TABLE, 2));
    const before = store.get(lobbyBalanceCentsAtom);

    send(withSeats(TABLE, 1));
    await vi.advanceTimersByTimeAsync(ASKED_BY_MS);

    expect([before, store.get(lobbyBalanceCentsAtom)]).toEqual([
      null,
      BALANCE_CENTS,
    ]);
  });

  it("is asked about once", async () => {
    const { send } = withCreditsAtTable();
    send(withSeats(TABLE, 2));

    send(withSeats(TABLE, 1));
    send(withSeats(TABLE, 1));
    await vi.advanceTimersByTimeAsync(ASKED_BY_MS);
    send(withSeats(TABLE, 1));
    await vi.advanceTimersByTimeAsync(ASKED_BY_MS);

    expect(askedServer.mock.calls).toEqual([["/api/me"]]);
  });

  it("asks nothing at that table, which says so itself", async () => {
    const { send } = withCreditsAtTable(TABLE);
    send(withSeats(TABLE, 2));

    send(withSeats(TABLE, 1));
    await vi.advanceTimersByTimeAsync(ASKED_BY_MS);

    expect(askedServer).not.toHaveBeenCalled();
  });
});

it.each([
  ["someone sits down there", TABLE, 1, 2],
  ["a seat is freed at another", OTHER_TABLE, 2, 1],
])("asks nothing when %s", async (_name, table, before, after) => {
  const { send } = withCreditsAtTable();
  send(withSeats(table, before));

  send(withSeats(table, after));
  await vi.advanceTimersByTimeAsync(ASKED_BY_MS);

  expect(askedServer).not.toHaveBeenCalled();
});
