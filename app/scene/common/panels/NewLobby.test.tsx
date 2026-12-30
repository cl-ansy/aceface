// @vitest-environment happy-dom
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { viewFor } from "@aceface/engine/blackjack";
import type { TableState } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import { TableDialog } from "@/scene/common/panels/TableDialog";
import type { Account } from "@/session/account";
import type { AccountLink } from "@/session/accountLink";
import {
  accountAtom,
  accountDialogAtom,
  accountLinkAtom,
} from "@/state/accountAtoms";
import {
  currentTableAtom,
  displayedViewAtom,
  tableSwitchAtom,
  tableViewAtom,
  youAtom,
} from "@/state/blackjackAtoms";
import { leaveTableAtom, tableDialogAtom } from "@/state/tableAtoms";

import { MAIN_TABLE } from "../../../../apiContract.ts";
import type { OpenLobby } from "../../../../apiContract.ts";

const FIRST_LOAD_TIMEOUT_MS = 4000;
const CODE = "ABC234";
const SEAT = 3;
const BET_CENTS = 1000;
const GUEST: Account = {
  id: "player-1",
  email: null,
  name: "Guest 4821",
  canPickName: false,
};
const SAVED: Account = { ...GUEST, email: "ada@example.com" };
const LINK: AccountLink = {
  purpose: "reset",
  token: "a-link-token",
  email: "ada@example.com",
  playerId: GUEST.id,
};
const LOBBY: OpenLobby = {
  code: CODE,
  name: null,
  games: ["blackjack"],
  people: 0,
  freeSeats: 7,
  isFull: false,
};

const fetchStub = vi.fn<typeof fetch>();
let store: Store;

function savedPlayerInLobby(): Store {
  const inLobby = createStore();
  inLobby.set(accountAtom, SAVED);
  inLobby.set(currentTableAtom, null);
  return inLobby;
}

beforeEach(() => {
  localStorage.clear();
  fetchStub
    .mockReset()
    .mockImplementation(async () =>
      Response.json({ code: CODE }, { status: 201 }),
    );
  vi.stubGlobal("fetch", fetchStub);
  store = savedPlayerInLobby();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** A page with the dialog, as each table's and the lobby's has. */
function openPage() {
  return render(
    <Provider store={store}>
      <TableDialog />
    </Provider>,
  );
}

function tableWithBet(): TableState {
  return applied(seatedTable([SEAT, 5]), {
    type: "bet",
    seat: SEAT,
    amountCents: BET_CENTS,
  }).state;
}

/** Shows a table as you see it from your seat. */
function showTable(table: TableState): void {
  const view = viewFor(table, [SEAT]);
  store.set(tableViewAtom, view);
  store.set(displayedViewAtom, view);
}

async function openNewLobby(): Promise<void> {
  store.set(tableDialogAtom, "new");
  openPage();
  await screen.findByRole(
    "button",
    { name: /^(Make lobby|Create account)$/ },
    { timeout: FIRST_LOAD_TIMEOUT_MS },
  );
}

function click(name: string): Promise<void> {
  return userEvent.click(screen.getByRole("button", { name }));
}

function countKey(game: string, count: number): HTMLInputElement {
  const group = screen.getByRole("group", { name: `${game} tables` });
  return within(group).getByRole("radio", { name: String(count) });
}

function pick(game: string, count: number): Promise<void> {
  return userEvent.click(countKey(game, count));
}

function countsOff(game: string): ReadonlyArray<number> {
  return [0, 1, 2, 3, 4].filter((count) => countKey(game, count).disabled);
}

function sentBody(): string {
  return String(fetchStub.mock.calls[0]?.[1]?.body);
}

describe("a new lobby's tables", () => {
  it.each([
    ["blackjack in the lobby", null, "Blackjack"],
    ["the game you're at", `${CODE}-roulette-1`, "Roulette"],
  ])("start as one of %s", async (_, table, game) => {
    store.set(currentTableAtom, table);
    await openNewLobby();

    expect(countKey(game, 1).checked).toBe(true);
  });

  it("are asked for one by one", async () => {
    await openNewLobby();
    await pick("Blackjack", 2);
    await pick("Roulette", 1);

    await click("Make lobby");

    expect(sentBody()).toBe(
      '{"name":null,"games":["blackjack","blackjack","roulette"]}',
    );
  });

  it("can't be more than four in all", async () => {
    await openNewLobby();

    await pick("Blackjack", 3);

    expect([countsOff("Blackjack"), countsOff("Roulette")]).toEqual([
      [],
      [2, 3, 4],
    ]);
  });

  it("can't be none", async () => {
    await openNewLobby();

    await pick("Blackjack", 0);

    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Make lobby" })
        .disabled,
    ).toBe(true);
  });
});

describe("a guest", () => {
  it("is asked for an account and sees no form", async () => {
    store.set(accountAtom, GUEST);

    await openNewLobby();

    expect([
      screen.getByRole("dialog").textContent?.includes("Create an account"),
      screen.queryByRole("textbox"),
    ]).toEqual([true, null]);
  });

  it("is asked too when only the server knows they are one", async () => {
    fetchStub.mockImplementation(async () =>
      Response.json({ error: "notSaved" }, { status: 403 }),
    );
    await openNewLobby();

    await click("Make lobby");

    expect(
      await screen.findByRole("button", { name: "Create account" }),
    ).toBeDefined();
  });

  it("goes to the account's dialog in place of this one", async () => {
    store.set(accountAtom, GUEST);
    await openNewLobby();

    await click("Create account");

    expect([store.get(accountDialogAtom), store.get(tableDialogAtom)]).toEqual([
      true,
      null,
    ]);
  });
});

/** A guest who went from Host a lobby to save their account. */
async function wentToSave(): Promise<void> {
  store.set(accountAtom, GUEST);
  await openNewLobby();
  await click("Create account");
}

function dialogsOpen() {
  return {
    account: store.get(accountDialogAtom),
    table: store.get(tableDialogAtom),
  };
}

/** The page after a link in another tab, a sign-in or a move to a table. */
function nextPage(): void {
  cleanup();
  store = savedPlayerInLobby();
  openPage();
}

describe("a guest who went to save their account", () => {
  it("gets Host a lobby in place of the account's dialog once it's saved", async () => {
    await wentToSave();

    act(() => store.set(accountAtom, SAVED));

    expect(dialogsOpen()).toEqual({ account: false, table: "new" });
  });

  it("gets it on the next page too", async () => {
    await wentToSave();

    nextPage();

    expect(dialogsOpen().table).toBe("new");
  });

  it("gets it again after going to a table", async () => {
    await wentToSave();
    act(() => store.set(accountAtom, SAVED));
    act(() => store.set(leaveTableAtom));

    nextPage();

    expect(dialogsOpen().table).toBe("new");
  });

  it("gets it once their hand is over", async () => {
    await wentToSave();
    act(() => {
      store.set(currentTableAtom, MAIN_TABLE);
      showTable(tableWithBet());
    });
    act(() => store.set(accountAtom, SAVED));
    const during = dialogsOpen().table;

    act(() => showTable(seatedTable([SEAT])));

    expect([during, dialogsOpen().table]).toEqual([null, "new"]);
  });

  it("gets it at no table that hasn't said if they have a bet out", async () => {
    await wentToSave();
    act(() => store.set(currentTableAtom, MAIN_TABLE));

    act(() => store.set(accountAtom, SAVED));

    expect(dialogsOpen().table).toBeNull();
  });

  it("isn't taken off a link that's still open", async () => {
    await wentToSave();
    act(() => store.set(accountLinkAtom, LINK));

    act(() => store.set(accountAtom, SAVED));

    expect(dialogsOpen()).toEqual({ account: true, table: null });
  });

  it("doesn't get it again once it's been closed", async () => {
    await wentToSave();
    act(() => store.set(accountAtom, SAVED));
    await userEvent.keyboard("{Escape}");

    nextPage();

    expect(dialogsOpen().table).toBeNull();
  });

  it("doesn't get it again once they've made one", async () => {
    await wentToSave();
    act(() => store.set(accountAtom, SAVED));
    await click("Make lobby");
    await screen.findByRole("dialog", { name: "Lobby made" });

    nextPage();

    expect(dialogsOpen().table).toBeNull();
  });
});

it("doesn't open by itself for anyone else", () => {
  openPage();

  expect(store.get(tableDialogAtom)).toBeNull();
});

/** Makes a lobby that the server then says this of. */
async function makeLobby(...lobbies: ReadonlyArray<OpenLobby>): Promise<void> {
  fetchStub.mockImplementation(async (_, init) =>
    init?.method === "POST"
      ? Response.json({ code: CODE }, { status: 201 })
      : Response.json({ lobbies }),
  );
  await openNewLobby();
  await click("Make lobby");
  await screen.findByRole("dialog", { name: "Lobby made" });
}

it("has the focus on the sheet once it's made", async () => {
  await makeLobby(LOBBY);

  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole("dialog")),
  );
});

describe("Copy link", () => {
  it("says it has copied", async () => {
    await makeLobby(LOBBY);
    vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();

    await click("Copy link");

    expect(await screen.findByRole("button", { name: "Copied" })).toBeDefined();
  });

  it("says what to do when the browser refuses", async () => {
    await makeLobby(LOBBY);
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(
      new DOMException("Refused"),
    );

    await click("Copy link");

    expect(
      await screen.findByText(/^Your browser didn’t copy it/),
    ).toBeDefined();
    expect(screen.getByRole("button", { name: "Copy link" })).toBeDefined();
  });
});

describe("the key once it's made", () => {
  it("goes to a one-table lobby's table", async () => {
    await makeLobby(LOBBY);

    await click("Go to table");

    await waitFor(() =>
      expect(store.get(tableSwitchAtom)).toMatchObject({
        lobby: CODE,
        table: `${CODE}-blackjack-1`,
      }),
    );
  });

  it("goes there once when it's pressed again during the lookup", async () => {
    await makeLobby(LOBBY);
    const lookup = Promise.withResolvers<Response>();
    fetchStub.mockImplementation(async () => (await lookup.promise).clone());
    const switches = vi.fn();
    store.sub(tableSwitchAtom, switches);

    await click("Go to table");
    await click("Go to table");
    await act(async () => lookup.resolve(Response.json({ lobbies: [LOBBY] })));

    await waitFor(() => expect(switches).toHaveBeenCalledOnce());
  });

  it("stays on while the lobby is looked up", async () => {
    await makeLobby();
    fetchStub.mockReturnValue(new Promise(() => {}));

    await click("Go to table");

    expect(screen.getByRole("button", { name: "Go to table" })).toHaveProperty(
      "disabled",
      false,
    );
  });

  it("says why it can't, and goes nowhere", async () => {
    await makeLobby();

    await click("Go to table");

    await screen.findByText("That lobby isn’t open.");
    expect(store.get(tableSwitchAtom)).toBeNull();
  });
});

describe("Make lobby", () => {
  it("stays on while the lobby is made", async () => {
    fetchStub.mockReturnValue(new Promise(() => {}));
    await openNewLobby();

    await click("Make lobby");

    expect(screen.getByRole("button", { name: "Making…" })).toHaveProperty(
      "disabled",
      false,
    );
  });

  it("sends once when it's pressed again before the answer", async () => {
    fetchStub.mockReturnValue(new Promise(() => {}));
    await openNewLobby();

    await click("Make lobby");
    await click("Making…");

    expect(fetchStub).toHaveBeenCalledOnce();
  });

  it("keeps the focus when the request fails", async () => {
    fetchStub.mockRejectedValue(new TypeError("Failed to fetch"));
    await openNewLobby();

    await click("Make lobby");

    await screen.findByText(/^No answer\./);
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Make lobby" }),
    );
  });

  it("puts the focus on a name that's refused", async () => {
    fetchStub.mockImplementation(async () =>
      Response.json({ error: "nameNotAllowed" }, { status: 422 }),
    );
    await openNewLobby();

    await click("Make lobby");

    await screen.findByText(/^That name isn’t allowed\./);
    expect(document.activeElement).toBe(screen.getByRole("textbox"));
  });
});

it("leaves you in your seat when the lobby isn't made", async () => {
  showTable(seatedTable([SEAT]));
  fetchStub.mockRejectedValue(new TypeError("Failed to fetch"));
  await openNewLobby();

  await click("Make lobby");

  await screen.findByText(/^No answer\./);
  expect([store.get(youAtom)?.seat, store.get(tableSwitchAtom)]).toEqual([
    SEAT,
    null,
  ]);
});
