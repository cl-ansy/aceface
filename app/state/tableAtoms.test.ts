import { createStore } from "jotai";
import type { Store } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { viewFor } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import {
  currentTableAtom,
  tableSwitchAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";
import {
  joinTableAtom,
  leaveTableAtom,
  loadLobbyAtom,
  lobbyAtom,
  makeTableAtom,
  newTableAtom,
  newTableGameAtom,
  tableDialogAtom,
} from "@/state/tableAtoms";
import type { TableDialog } from "@/state/tableAtoms";

const CODE = "ABC234";
const NAME = "Night Owls";
const NIGHT_OWLS = {
  code: CODE,
  name: NAME,
  game: "blackjack",
  minBetCents: 100,
  seats: 7,
  seatsTaken: 1,
};
const EARLY_BIRDS = { ...NIGHT_OWLS, name: "Early Birds" };
const SEAT = 3;
const BET_CENTS = 1000;

const fetchStub = vi.fn<typeof fetch>();
const assign = vi.fn<(url: string) => void>();
let store: Store;

beforeEach(() => {
  fetchStub
    .mockReset()
    .mockImplementation(async () => Response.json({ code: CODE }));
  assign.mockReset();
  vi.stubGlobal("fetch", fetchStub);
  vi.stubGlobal("location", { assign });
  store = createStore();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The idempotency key of each request so far. */
function sentKeys(): ReadonlyArray<string | null> {
  return fetchStub.mock.calls.map(([, init]) =>
    new Headers(init?.headers).get("idempotency-key"),
  );
}

describe("making a table", () => {
  it("doesn't start as New table is opened", () => {
    store.set(tableDialogAtom, "new");

    expect(fetchStub).not.toHaveBeenCalled();
  });

  it("gives the new table's code", async () => {
    await store.set(makeTableAtom, NAME, "blackjack");

    expect(store.get(newTableAtom)).toEqual({ kind: "made", code: CODE });
  });

  it("makes one table for a double submit", async () => {
    await Promise.all([
      store.set(makeTableAtom, NAME, "blackjack"),
      store.set(makeTableAtom, NAME, "blackjack"),
    ]);

    expect(fetchStub).toHaveBeenCalledOnce();
  });

  it("makes no other once it has made one", async () => {
    await store.set(makeTableAtom, NAME, "blackjack");

    await store.set(makeTableAtom, NAME, "blackjack");

    expect(fetchStub).toHaveBeenCalledOnce();
  });

  it("keeps the table it made when it's opened again", async () => {
    await store.set(makeTableAtom, NAME, "blackjack");
    store.set(tableDialogAtom, null);

    store.set(tableDialogAtom, "new");

    expect(store.get(newTableAtom)).toEqual({ kind: "made", code: CODE });
  });

  it("keeps the name when it fails", async () => {
    fetchStub.mockResolvedValue(
      Response.json({ error: "nameNotAllowed" }, { status: 400 }),
    );

    await store.set(makeTableAtom, NAME, "blackjack");

    expect(store.get(newTableAtom)).toEqual({
      kind: "failed",
      reason: "nameNotAllowed",
      name: NAME,
    });
  });

  it("can be tried again after a failure", async () => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.set(makeTableAtom, NAME, "blackjack");

    await store.set(makeTableAtom, NAME, "blackjack");

    expect(store.get(newTableAtom)).toEqual({ kind: "made", code: CODE });
  });

  it("tries the same name again with the same key", async () => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.set(makeTableAtom, NAME, "blackjack");

    await store.set(makeTableAtom, NAME, "blackjack");

    const [first, second] = sentKeys();
    expect(first).toEqual(expect.any(String));
    expect(second).toBe(first);
  });

  it("keeps the key when the dialog is opened again", async () => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.set(makeTableAtom, NAME, "blackjack");
    store.set(tableDialogAtom, "new");

    await store.set(makeTableAtom, NAME, "blackjack");

    const [first, second] = sentKeys();
    expect(first).toEqual(expect.any(String));
    expect(second).toBe(first);
  });

  it.each([
    ["a space after it", "Dealer's Den", "Dealer's Den "],
    ["a curly apostrophe", "Dealer's Den", "Dealer’s Den"],
  ])("keeps the key for a name retyped with %s", async (_how, typed, again) => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.set(makeTableAtom, typed, "blackjack");

    await store.set(makeTableAtom, again, "blackjack");

    const [first, second] = sentKeys();
    expect(first).toEqual(expect.any(String));
    expect(second).toBe(first);
  });

  it("makes a new key for another name", async () => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.set(makeTableAtom, NAME, "blackjack");

    await store.set(makeTableAtom, "Early Birds", "blackjack");

    const [first, second] = sentKeys();
    expect(second).not.toBe(first);
  });

  it("makes a new key for the same name at another game", async () => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.set(makeTableAtom, NAME, "blackjack");

    await store.set(makeTableAtom, NAME, "roulette");

    const [first, second] = sentKeys();
    expect(second).not.toBe(first);
  });

  it("starts on the game you're at", () => {
    store.set(currentTableAtom, "RABC234");

    expect(store.get(newTableGameAtom)).toBe("roulette");
  });

  it("stays on the game that's being made", () => {
    fetchStub.mockReturnValue(new Promise(() => {}));

    void store.set(makeTableAtom, NAME, "roulette");

    expect(store.get(newTableGameAtom)).toBe("roulette");
  });
});

describe("leaving a table", () => {
  it("asks for another table with the same name and game", async () => {
    await store.set(makeTableAtom, NAME, "blackjack");
    store.set(leaveTableAtom);

    await store.set(makeTableAtom, NAME, "blackjack");

    const [first, second] = sentKeys();
    expect(second).not.toBe(first);
  });

  it("keeps a table that's still being made", async () => {
    const answer = Promise.withResolvers<Response>();
    fetchStub.mockReturnValue(answer.promise);
    const made = store.set(makeTableAtom, NAME, "blackjack");
    store.set(leaveTableAtom);

    answer.resolve(Response.json({ code: CODE }));
    await made;

    expect(store.get(newTableAtom)).toEqual({ kind: "made", code: CODE });
  });

  it("closes its dialog", () => {
    store.set(tableDialogAtom, "join");

    store.set(leaveTableAtom);

    expect(store.get(tableDialogAtom)).toBeNull();
  });
});

describe("opening a dialog about tables", () => {
  it("makes no table to join one", () => {
    store.set(tableDialogAtom, "join");

    expect(fetchStub).not.toHaveBeenCalled();
  });

  it("takes down an old failure to make a table", async () => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.set(makeTableAtom, NAME, "blackjack");

    store.set(tableDialogAtom, "new");

    expect(store.get(newTableAtom)).toBeNull();
  });

  it("takes down an old failure to leave", () => {
    store.set(tableSwitchAtom, { table: CODE, status: "failed" });

    store.set(tableDialogAtom, "join");

    expect(store.get(tableSwitchAtom)).toBeNull();
  });
});

describe("the lobby", () => {
  beforeEach(() => {
    fetchStub.mockImplementation(async () =>
      Response.json({ tables: [NIGHT_OWLS] }),
    );
  });

  it("loads as it's opened", async () => {
    store.set(tableDialogAtom, "lobby");

    await vi.waitFor(() => {
      expect(store.get(lobbyAtom)).toEqual({
        tables: [NIGHT_OWLS],
        status: "loaded",
      });
    });
  });

  it("shows no rows from the last time it was open", async () => {
    await store.set(loadLobbyAtom);

    store.set(tableDialogAtom, "lobby");

    expect(store.get(lobbyAtom)).toEqual({ tables: null, status: "loading" });
  });

  it("keeps its rows while it's refreshed", async () => {
    await store.set(loadLobbyAtom);

    void store.set(loadLobbyAtom);

    expect(store.get(lobbyAtom)).toEqual({
      tables: [NIGHT_OWLS],
      status: "loading",
    });
  });

  it("shows the refreshed list", async () => {
    await store.set(loadLobbyAtom);
    fetchStub.mockResolvedValue(Response.json({ tables: [EARLY_BIRDS] }));

    await store.set(loadLobbyAtom);

    expect(store.get(lobbyAtom)?.tables).toEqual([EARLY_BIRDS]);
  });

  it("ignores an older answer that comes late", async () => {
    const older = Promise.withResolvers<Response>();
    fetchStub.mockReturnValueOnce(older.promise);
    const olderLoad = store.set(loadLobbyAtom);
    await store.set(loadLobbyAtom);

    older.resolve(Response.json({ tables: [EARLY_BIRDS] }));
    await olderLoad;

    expect(store.get(lobbyAtom)?.tables).toEqual([NIGHT_OWLS]);
  });

  it("keeps its rows when a refresh fails", async () => {
    await store.set(loadLobbyAtom);
    fetchStub.mockRejectedValue(new TypeError("Failed to fetch"));

    await store.set(loadLobbyAtom);

    expect(store.get(lobbyAtom)).toEqual({
      tables: [NIGHT_OWLS],
      status: "noAnswer",
    });
  });
});

/** The player closes the dialog while the server looks for the code. */
function closedDuringLookup(thenOpen: TableDialog | null) {
  const answer = Promise.withResolvers<Response>();
  fetchStub.mockReturnValue(answer.promise);
  store.set(tableDialogAtom, "join");
  const joined = store.set(joinTableAtom, CODE);
  store.set(tableDialogAtom, null);
  store.set(tableDialogAtom, thenOpen);
  return { joined, answer };
}

describe("joining with a code", () => {
  it("goes to the table by the code the server gives", async () => {
    await store.set(joinTableAtom, "abc234");

    expect(assign).toHaveBeenCalledWith("/t/ABC234");
  });

  it("goes to a roulette table by its longer code", async () => {
    fetchStub.mockResolvedValue(Response.json({ code: "RABC234" }));

    await store.set(joinTableAtom, "rabc234");

    expect(assign).toHaveBeenCalledWith("/t/RABC234");
  });

  it.each([null, "join"] as const)(
    "goes nowhere once its dialog is closed, with %s open after",
    async (thenOpen) => {
      const { joined, answer } = closedDuringLookup(thenOpen);

      answer.resolve(Response.json({ code: CODE }));
      await joined;

      expect(assign).not.toHaveBeenCalled();
    },
  );

  it("has no failure for a dialog opened since", async () => {
    const { joined, answer } = closedDuringLookup("join");

    answer.resolve(new Response(null, { status: 404 }));

    expect(await joined).toBeNull();
  });

  it("says when no table has it", async () => {
    fetchStub.mockResolvedValue(new Response(null, { status: 404 }));

    expect(await store.set(joinTableAtom, CODE)).toBe("missing");
  });

  it("says when there's no answer", async () => {
    fetchStub.mockRejectedValue(new TypeError("Failed to fetch"));

    expect(await store.set(joinTableAtom, CODE)).toBe("noAnswer");
  });

  it("says when the session has ended", async () => {
    fetchStub.mockResolvedValue(new Response(null, { status: 401 }));

    expect(await store.set(joinTableAtom, CODE)).toBe("sessionEnded");
  });

  it("says when you're already there", async () => {
    store.set(currentTableAtom, CODE);

    expect(await store.set(joinTableAtom, "abc234")).toBe("alreadyHere");
  });

  it("says when a hand is in the way", async () => {
    const { state } = applied(seatedTable([SEAT, 5]), {
      type: "bet",
      seat: SEAT,
      amountCents: BET_CENTS,
    });
    store.set(tableViewAtom, viewFor(state, [SEAT]));

    expect(await store.set(joinTableAtom, CODE)).toBe("handInTheWay");
  });

  it("says when your seat can't be left yet", async () => {
    store.set(tableViewAtom, viewFor(seatedTable([SEAT, 5]), [SEAT]));

    expect(await store.set(joinTableAtom, CODE)).toBe("notNow");
  });
});
