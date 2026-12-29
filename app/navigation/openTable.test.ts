import { createStore } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeWindow } from "@/connection/testing/fakeWindow";
import { createTableOpener, openTableAtom } from "@/navigation/openTable";
import type { GameStart } from "@/navigation/openTable";
import { currentTableAtom } from "@/state/blackjackAtoms";

const BLACKJACK_CODE = "ABC234";

function Page() {
  return null;
}

/** An opener whose chunks load at once unless the test says how, with what each table did, oldest first. */
function opener({
  roulette,
  isNewVersionOut = false,
}: {
  roulette?: () => Promise<GameStart>;
  isNewVersionOut?: boolean;
} = {}) {
  const store = createStore();
  const log: Array<string> = [];
  const loaded: GameStart = {
    Page,
    start: (_store, _win, table) => {
      log.push(`open ${table}`);
      return () => log.push(`leave ${table}`);
    },
  };
  const openTable = createTableOpener({
    store,
    win: fakeWindow("https://gambaly.com").win,
    access: { session: { signIn: vi.fn() }, lookUp: vi.fn() },
    starts: {
      blackjack: async () => loaded,
      roulette: roulette ?? (async () => loaded),
    },
    isNewVersionOut: () => isNewVersionOut,
    reload: () => log.push("reload"),
  });
  return { store, log, loaded, openTable };
}

function settle(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("opening a table", () => {
  it("leaves the last one before it opens the next", async () => {
    const { log, openTable } = opener();
    openTable("main");
    await settle();

    openTable("roulette");
    await settle();

    expect(log).toEqual(["open main", "leave main", "open roulette"]);
  });

  it("opens the same one once", async () => {
    const { log, openTable } = opener();
    openTable("main");
    await settle();

    openTable("main");
    await settle();

    expect(log).toEqual(["open main"]);
  });

  it("goes between two tables of one game", async () => {
    const { log, openTable } = opener();
    openTable("main");
    await settle();

    openTable(BLACKJACK_CODE);
    await settle();

    expect(log).toEqual(["open main", "leave main", "open ABC234"]);
  });

  it("says which table the page is at", () => {
    const { store, openTable } = opener();

    openTable("roulette");

    expect([
      store.get(currentTableAtom),
      store.get(openTableAtom)?.table,
    ]).toEqual(["roulette", "roulette"]);
  });

  it("never opens one that's left while its chunk loads", async () => {
    const chunk = Promise.withResolvers<GameStart>();
    const { log, loaded, openTable } = opener({
      roulette: () => chunk.promise,
    });
    openTable("roulette");
    openTable("main");

    chunk.resolve(loaded);
    await settle();

    expect(log).toEqual(["open main"]);
  });

  it("opens one once that's gone back to while its chunk loads", async () => {
    const chunk = Promise.withResolvers<GameStart>();
    const { log, loaded, openTable } = opener({
      roulette: () => chunk.promise,
    });
    openTable("roulette");
    openTable("main");
    openTable("roulette");

    chunk.resolve(loaded);
    await settle();

    expect(log).toEqual(["open roulette"]);
  });

  it("opens the next one after a chunk that didn't load", async () => {
    const { log, openTable } = opener({
      roulette: () => Promise.reject(new TypeError("Failed to fetch")),
    });
    openTable("roulette");
    await settle();

    openTable("main");
    await settle();

    expect(log).toEqual(["open main"]);
  });
});

describe("opening a table once a new version is out", () => {
  it("loads the page again for the next one", async () => {
    const { log, openTable } = opener({ isNewVersionOut: true });
    openTable("main");
    await settle();

    openTable("roulette");
    await settle();

    expect(log).toEqual(["open main", "reload"]);
  });

  it("doesn't for the one that's open", async () => {
    const { log, openTable } = opener({ isNewVersionOut: true });
    openTable("main");
    await settle();

    openTable("main");
    await settle();

    expect(log).toEqual(["open main"]);
  });
});
