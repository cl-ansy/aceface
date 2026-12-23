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
  makeTableAtom,
  newTableAtom,
  tableDialogAtom,
} from "@/state/tableAtoms";
import type { TableDialog } from "@/state/tableAtoms";

const CODE = "ABC234";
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

describe("making a table", () => {
  it("starts as New table is opened", async () => {
    store.set(tableDialogAtom, "new");

    await vi.waitFor(() => {
      expect(store.get(newTableAtom)).toEqual({ kind: "made", code: CODE });
    });
  });

  it("sends one request for a double tap", async () => {
    await Promise.all([store.set(makeTableAtom), store.set(makeTableAtom)]);

    expect(fetchStub).toHaveBeenCalledOnce();
  });

  it("keeps the table it made when it's opened again", async () => {
    await store.set(makeTableAtom);
    store.set(tableDialogAtom, null);

    store.set(tableDialogAtom, "new");

    expect(fetchStub).toHaveBeenCalledOnce();
  });

  it("can be tried again after a failure", async () => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.set(makeTableAtom);

    await store.set(makeTableAtom);

    expect(store.get(newTableAtom)).toEqual({ kind: "made", code: CODE });
  });
});

describe("opening a dialog about tables", () => {
  it("makes no table to join one", () => {
    store.set(tableDialogAtom, "join");

    expect(fetchStub).not.toHaveBeenCalled();
  });

  it("takes down an old failure to leave", () => {
    store.set(tableSwitchAtom, { table: CODE, status: "failed" });

    store.set(tableDialogAtom, "join");

    expect(store.get(tableSwitchAtom)).toBeNull();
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
});
