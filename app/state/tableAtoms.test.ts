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
import { seatTableAtom } from "@/state/lobby";
import { statsDialogAtom } from "@/state/statsDialogAtom";
import {
  goToLobbyAtom,
  joinLobbyAtom,
  leaveTableAtom,
  loadLobbiesAtom,
  lobbiesAtom,
  makeLobbyAtom,
  newLobbyAtom,
  tableDialogAtom,
} from "@/state/tableAtoms";
import type { NewLobby, TableDialog } from "@/state/tableAtoms";

import type { GameName, OpenLobby } from "../../apiContract.ts";

const CODE = "ABC234";
const NAME = "Night Owls";
const NIGHT_OWLS: OpenLobby = {
  code: CODE,
  name: NAME,
  games: ["blackjack", "roulette"],
  people: 4,
  freeSeats: 11,
  isFull: false,
};
const EARLY_BIRDS = { ...NIGHT_OWLS, name: "Early Birds" };
const MADE: NewLobby = { kind: "made", code: CODE, games: ["blackjack"] };
const SEAT = 3;
const BET_CENTS = 1000;

const fetchStub = vi.fn<typeof fetch>();
let store: Store;

beforeEach(() => {
  fetchStub
    .mockReset()
    .mockImplementation(async () => Response.json({ code: CODE }));
  vi.stubGlobal("fetch", fetchStub);
  // Node warns when its own is used.
  vi.stubGlobal("localStorage", undefined);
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

describe("making a lobby", () => {
  it("doesn't start as Host a lobby is opened", () => {
    store.set(tableDialogAtom, "new");

    expect(fetchStub).not.toHaveBeenCalled();
  });

  it("gives the new lobby's code", async () => {
    await store.set(makeLobbyAtom, NAME, ["blackjack"]);

    expect(store.get(newLobbyAtom)).toEqual(MADE);
  });

  it("makes one lobby for a double submit", async () => {
    await Promise.all([
      store.set(makeLobbyAtom, NAME, ["blackjack"]),
      store.set(makeLobbyAtom, NAME, ["blackjack"]),
    ]);

    expect(fetchStub).toHaveBeenCalledOnce();
  });

  it("makes no other once it has made one", async () => {
    await store.set(makeLobbyAtom, NAME, ["blackjack"]);

    await store.set(makeLobbyAtom, NAME, ["blackjack"]);

    expect(fetchStub).toHaveBeenCalledOnce();
  });

  it("keeps the lobby it made when it's opened again", async () => {
    await store.set(makeLobbyAtom, NAME, ["blackjack"]);
    store.set(tableDialogAtom, null);

    store.set(tableDialogAtom, "new");

    expect(store.get(newLobbyAtom)).toEqual(MADE);
  });

  it("keeps the name when it fails", async () => {
    fetchStub.mockResolvedValue(
      Response.json({ error: "nameNotAllowed" }, { status: 400 }),
    );

    await store.set(makeLobbyAtom, NAME, ["blackjack"]);

    expect(store.get(newLobbyAtom)).toEqual({
      kind: "failed",
      reason: "nameNotAllowed",
      name: NAME,
      games: ["blackjack"],
    });
  });

  it("can be tried again after a failure", async () => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.set(makeLobbyAtom, NAME, ["blackjack"]);

    await store.set(makeLobbyAtom, NAME, ["blackjack"]);

    expect(store.get(newLobbyAtom)).toEqual(MADE);
  });

  it("tries the same name again with the same key", async () => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.set(makeLobbyAtom, NAME, ["blackjack"]);

    await store.set(makeLobbyAtom, NAME, ["blackjack"]);

    const [first, second] = sentKeys();
    expect(first).toEqual(expect.any(String));
    expect(second).toBe(first);
  });

  it("keeps the key when the dialog is opened again", async () => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.set(makeLobbyAtom, NAME, ["blackjack"]);
    store.set(tableDialogAtom, "new");

    await store.set(makeLobbyAtom, NAME, ["blackjack"]);

    const [first, second] = sentKeys();
    expect(first).toEqual(expect.any(String));
    expect(second).toBe(first);
  });

  it.each([
    ["a space after it", "Dealer's Den", "Dealer's Den "],
    ["a curly apostrophe", "Dealer's Den", "Dealer’s Den"],
  ])("keeps the key for a name retyped with %s", async (_how, typed, again) => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.set(makeLobbyAtom, typed, ["blackjack"]);

    await store.set(makeLobbyAtom, again, ["blackjack"]);

    const [first, second] = sentKeys();
    expect(first).toEqual(expect.any(String));
    expect(second).toBe(first);
  });

  it("makes a new key for another name", async () => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.set(makeLobbyAtom, NAME, ["blackjack"]);

    await store.set(makeLobbyAtom, "Early Birds", ["blackjack"]);

    const [first, second] = sentKeys();
    expect(second).not.toBe(first);
  });

  it.each<[string, ReadonlyArray<GameName>]>([
    ["another game", ["roulette"]],
    ["another table", ["blackjack", "blackjack"]],
  ])("makes a new key for the same name with %s", async (_, games) => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.set(makeLobbyAtom, NAME, ["blackjack"]);

    await store.set(makeLobbyAtom, NAME, games);

    const [first, second] = sentKeys();
    expect(second).not.toBe(first);
  });
});

describe("leaving a table", () => {
  it("asks for another lobby with the same name and tables", async () => {
    await store.set(makeLobbyAtom, NAME, ["blackjack"]);
    store.set(leaveTableAtom);

    await store.set(makeLobbyAtom, NAME, ["blackjack"]);

    const [first, second] = sentKeys();
    expect(second).not.toBe(first);
  });

  it("keeps the key of a request that got no answer", async () => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.set(makeLobbyAtom, NAME, ["blackjack"]);
    store.set(leaveTableAtom);

    await store.set(makeLobbyAtom, NAME, ["blackjack"]);

    const [first, second] = sentKeys();
    expect(first).toEqual(expect.any(String));
    expect(second).toBe(first);
  });

  it("keeps a lobby that's still being made", async () => {
    const answer = Promise.withResolvers<Response>();
    fetchStub.mockReturnValue(answer.promise);
    const made = store.set(makeLobbyAtom, NAME, ["blackjack"]);
    store.set(leaveTableAtom);

    answer.resolve(Response.json({ code: CODE }));
    await made;

    expect(store.get(newLobbyAtom)).toEqual(MADE);
  });

  it("closes its dialog", () => {
    store.set(tableDialogAtom, "lobbies");

    store.set(leaveTableAtom);

    expect(store.get(tableDialogAtom)).toBeNull();
  });

  it("closes your stats", () => {
    store.set(statsDialogAtom, true);

    store.set(leaveTableAtom);

    expect(store.get(statsDialogAtom)).toBe(false);
  });
});

describe("opening a dialog about tables", () => {
  it("takes down an old failure to make a lobby", async () => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.set(makeLobbyAtom, NAME, ["blackjack"]);

    store.set(tableDialogAtom, "new");

    expect(store.get(newLobbyAtom)).toBeNull();
  });

  it("takes down an old failure to leave", () => {
    store.set(tableSwitchAtom, {
      lobby: CODE,
      table: null,
      status: "failed",
      move: "push",
    });

    store.set(tableDialogAtom, "lobbies");

    expect(store.get(tableSwitchAtom)).toBeNull();
  });
});

describe("the open lobbies", () => {
  beforeEach(() => {
    fetchStub.mockImplementation(async () =>
      Response.json({ lobbies: [NIGHT_OWLS] }),
    );
  });

  it("load as Other lobbies opens", async () => {
    store.set(tableDialogAtom, "lobbies");

    await vi.waitFor(() => {
      expect(store.get(lobbiesAtom)).toEqual({
        lobbies: [NIGHT_OWLS],
        status: "loaded",
      });
    });
  });

  it("show no rows from the last time it was open", async () => {
    await store.set(loadLobbiesAtom);

    store.set(tableDialogAtom, "lobbies");

    expect(store.get(lobbiesAtom)).toEqual({
      lobbies: null,
      status: "loading",
    });
  });

  it("keep their rows while they're refreshed", async () => {
    await store.set(loadLobbiesAtom);

    void store.set(loadLobbiesAtom);

    expect(store.get(lobbiesAtom)).toEqual({
      lobbies: [NIGHT_OWLS],
      status: "loading",
    });
  });

  it("show the refreshed list", async () => {
    await store.set(loadLobbiesAtom);
    fetchStub.mockResolvedValue(Response.json({ lobbies: [EARLY_BIRDS] }));

    await store.set(loadLobbiesAtom);

    expect(store.get(lobbiesAtom)?.lobbies).toEqual([EARLY_BIRDS]);
  });

  it("ignore an older answer that comes late", async () => {
    const older = Promise.withResolvers<Response>();
    fetchStub.mockReturnValueOnce(older.promise);
    const olderLoad = store.set(loadLobbiesAtom);
    await store.set(loadLobbiesAtom);

    older.resolve(Response.json({ lobbies: [EARLY_BIRDS] }));
    await olderLoad;

    expect(store.get(lobbiesAtom)?.lobbies).toEqual([NIGHT_OWLS]);
  });

  it("keep their rows when a refresh fails", async () => {
    await store.set(loadLobbiesAtom);
    fetchStub.mockRejectedValue(new TypeError("Failed to fetch"));

    await store.set(loadLobbiesAtom);

    expect(store.get(lobbiesAtom)).toEqual({
      lobbies: [NIGHT_OWLS],
      status: "noAnswer",
    });
  });
});

/** The server has these lobbies for any code. */
function serverHas(...lobbies: ReadonlyArray<OpenLobby>): void {
  fetchStub.mockImplementation(async () => Response.json({ lobbies }));
}

/** The player closes the dialog while the server looks for the code. */
function closedDuringLookup(thenOpen: TableDialog | null) {
  const answer = Promise.withResolvers<Response>();
  fetchStub.mockReturnValue(answer.promise);
  store.set(tableDialogAtom, "lobbies");
  const joined = store.set(joinLobbyAtom, CODE);
  store.set(tableDialogAtom, null);
  store.set(tableDialogAtom, thenOpen);
  return { joined, answer };
}

describe("going to a lobby", () => {
  it.each<[string, OpenLobby["games"], string | null]>([
    ["the lobby", ["blackjack", "roulette"], null],
    ["its only table", ["roulette"], "ABC234-roulette-1"],
    ["the lobby for a game it's too old to know", ["baccarat"], null],
  ])("goes to %s", (_, games, table) => {
    store.set(goToLobbyAtom, { code: CODE, games });

    expect(store.get(tableSwitchAtom)).toMatchObject({ lobby: CODE, table });
  });
});

describe("joining with a code", () => {
  beforeEach(() => serverHas(NIGHT_OWLS));

  it("goes to the lobby by the code the server gives", async () => {
    await store.set(joinLobbyAtom, "abc234");

    expect(store.get(tableSwitchAtom)?.lobby).toBe(CODE);
  });

  it("goes to a one-table lobby's table", async () => {
    serverHas({ ...NIGHT_OWLS, games: ["blackjack"] });

    await store.set(joinLobbyAtom, CODE);

    expect(store.get(tableSwitchAtom)?.table).toBe("ABC234-blackjack-1");
  });

  it.each([null, "lobbies"] as const)(
    "goes nowhere once its dialog is closed, with %s open after",
    async (thenOpen) => {
      const { joined, answer } = closedDuringLookup(thenOpen);

      answer.resolve(Response.json({ lobbies: [NIGHT_OWLS] }));
      await joined;

      expect(store.get(tableSwitchAtom)).toBeNull();
    },
  );

  it("has no failure for a dialog opened since", async () => {
    const { joined, answer } = closedDuringLookup("lobbies");

    answer.resolve(Response.json({ lobbies: [] }));

    expect(await joined).toBeNull();
  });

  it("goes nowhere when no lobby has it", async () => {
    serverHas();

    const failure = await store.set(joinLobbyAtom, CODE);

    expect([failure, store.get(tableSwitchAtom)]).toEqual(["missing", null]);
  });

  it("goes to the last of two lobbies picked at once", async () => {
    const first = Promise.withResolvers<Response>();
    fetchStub.mockReturnValueOnce(first.promise);
    const joined = store.set(joinLobbyAtom, "XYZ789");
    await store.set(joinLobbyAtom, CODE);

    first.resolve(Response.json({ lobbies: [] }));

    expect([await joined, store.get(tableSwitchAtom)?.lobby]).toEqual([
      null,
      CODE,
    ]);
  });

  it("goes nowhere when the lobby is full", async () => {
    serverHas({ ...NIGHT_OWLS, isFull: true });

    const failure = await store.set(joinLobbyAtom, CODE);

    expect([failure, store.get(tableSwitchAtom)]).toEqual(["full", null]);
  });

  it("goes to a full lobby that has your credits", async () => {
    serverHas({ ...NIGHT_OWLS, isFull: true });
    store.set(seatTableAtom, `${CODE}-blackjack-1`);

    expect(await store.set(joinLobbyAtom, CODE)).toBeNull();
  });

  it("says when there's no answer", async () => {
    fetchStub.mockRejectedValue(new TypeError("Failed to fetch"));

    expect(await store.set(joinLobbyAtom, CODE)).toBe("noAnswer");
  });

  it("says when you're already there", async () => {
    store.set(currentTableAtom, `${CODE}-roulette-1`);

    expect(await store.set(joinLobbyAtom, "abc234")).toBe("alreadyHere");
  });

  it("goes nowhere with a hand in the way", async () => {
    const { state } = applied(seatedTable([SEAT, 5]), {
      type: "bet",
      seat: SEAT,
      amountCents: BET_CENTS,
    });
    store.set(tableViewAtom, viewFor(state, [SEAT]));

    await store.set(joinLobbyAtom, CODE);

    expect(store.get(tableSwitchAtom)).toBeNull();
  });

  it("says when your seat can't be left yet", async () => {
    store.set(tableViewAtom, viewFor(seatedTable([SEAT, 5]), [SEAT]));

    expect(await store.set(joinLobbyAtom, CODE)).toBe("notNow");
  });
});
