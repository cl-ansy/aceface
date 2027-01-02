// @vitest-environment happy-dom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  fakeLobby,
  lobbyTable,
  lobbyView,
} from "@/connection/testing/fakeLobby";
import type { LobbyRefusal, StoppedStatus } from "@/connection/TableConnection";
import { LobbyTables } from "@/lobby/LobbyTables";
import { BAR_ID } from "@/lib/barFocus";
import { isFocusOwedAtom } from "@/lib/useArrivalFocus";
import { bindLobby } from "@/state/bindLobby";
import { currentTableAtom } from "@/state/blackjackAtoms";
import { accountAtom } from "@/state/accountAtoms";
import { enterLobbyAtom, seatTableAtom } from "@/state/lobby";
import {
  hasLobbySceneFailedAtom,
  listChoiceAtom,
  pointedTableAtom,
} from "@/state/lobbyScene";
import { tableSwitchAtom } from "@/state/switching";
import { tableDialogAtom } from "@/state/tableAtoms";

import type { LobbyTableView, LobbyView } from "../../apiContract.ts";

const LOBBY = "K7M2QX";
const BLACKJACK = "K7M2QX-blackjack-1";
const ROULETTE = "K7M2QX-roulette-1";

const ACCOUNT = {
  id: "player-1",
  email: null,
  name: "Guest 4821",
  canPickName: false,
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The lobby's screen, its panel open unless the test leaves that as it starts. */
function openLobby({
  seatTable = null,
  listChoice = true,
  hasAccount = true,
  ...view
}: Partial<Pick<LobbyView, "people" | "tables">> & {
  seatTable?: string | null;
  listChoice?: boolean | null;
  hasAccount?: boolean;
} = {}) {
  const store = createStore();
  const lobby = fakeLobby();
  bindLobby(store, lobby.connection);
  store.set(currentTableAtom, null);
  store.set(accountAtom, hasAccount ? ACCOUNT : null);
  store.set(seatTableAtom, seatTable);
  store.set(listChoiceAtom, listChoice);
  lobby.send(lobbyView(LOBBY, view));
  render(
    <Provider store={store}>
      <LobbyTables />
    </Provider>,
  );
  return { store, ...lobby };
}

function seated(count: number): LobbyTableView["taken"] {
  return Array.from({ length: count }, (_, index) => ({
    seat: index + 1,
    name: `Guest ${4821 + index}`,
    betCents: 0,
  }));
}

/** What the only table's row has for a key, or the text in its place. */
function rowKey(): string | undefined {
  const row = screen.getByRole("listitem");
  return (
    within(row).queryByRole("button")?.getAttribute("aria-label") ??
    within(row).queryByText("Closing")?.textContent ??
    undefined
  );
}

describe("a table's key", () => {
  it.each<[string, Partial<LobbyTableView>, string | null, string]>([
    ["joins one with room", {}, null, "Join Blackjack"],
    ["watches a full one", { taken: seated(7) }, null, "Watch Blackjack"],
    ["is gone from a closing one", { isClosing: true }, null, "Closing"],
    [
      "goes back to yours",
      { taken: seated(7) },
      BLACKJACK,
      "Go back to Blackjack",
    ],
    [
      "goes back to yours as it closes",
      { isClosing: true },
      BLACKJACK,
      "Go back to Blackjack",
    ],
  ])("%s", (_, table, seatTable, label) => {
    openLobby({ tables: [lobbyTable(BLACKJACK, table)], seatTable });

    expect(rowKey()).toBe(label);
  });

  it("goes to its table", async () => {
    const { store } = openLobby();

    await userEvent.click(
      screen.getByRole("button", { name: "Join Roulette" }),
    );

    expect(store.get(tableSwitchAtom)?.table).toBe(ROULETTE);
  });
});

describe("the list", () => {
  it("has a row for each table, however many there are", () => {
    openLobby({
      tables: [
        lobbyTable(BLACKJACK),
        lobbyTable(ROULETTE),
        lobbyTable("K7M2QX-roulette-2"),
      ],
    });

    expect(
      screen.getAllByRole("heading").map((title) => title.textContent),
    ).toEqual(["Blackjack", "Roulette", "Roulette 2"]);
  });

  it("says who's at a table and what they've bet", () => {
    openLobby({
      tables: [
        lobbyTable(BLACKJACK, {
          phase: "playing",
          taken: [
            { seat: 1, name: "Night Owl", betCents: 15_000 },
            { seat: 4, name: "Guest 4821", betCents: 0 },
          ],
        }),
      ],
    });

    expect(screen.getByRole("listitem").textContent).toContain(
      "Night Owl bets 150, Guest 4821",
    );
  });

  it("says how many seats a table has free, as its label does", () => {
    openLobby({
      tables: [
        lobbyTable(BLACKJACK, { phase: "betting", taken: seated(2) }),
        lobbyTable(ROULETTE, { phase: "betting", seats: 8, taken: seated(8) }),
      ],
    });

    expect(
      screen
        .getAllByText(/^Min /)
        .map((minimum) => minimum.parentElement?.textContent),
    ).toEqual([
      "Min 55 seats freeTaking bets",
      "Min 5No seats freeTaking bets",
    ]);
  });

  it("leaves out what a table's doing when it's too old to know", () => {
    openLobby({
      tables: [lobbyTable(BLACKJACK, { phase: "sideBets" })],
    });

    expect(screen.getByRole("listitem").textContent).not.toContain("sideBets");
  });
});

function lobbyLine(): HTMLElement {
  return screen.getByRole("button", { name: /^Lobby/ });
}

describe("the lobby's line", () => {
  it("has only how many are here while it's folded", () => {
    openLobby({ people: ["Night Owl", "Guest 4821"], listChoice: null });

    expect(
      screen.getAllByRole("button").map(({ textContent }) => textContent),
    ).toEqual(["Lobby 2 people here"]);
  });

  it("names who's here once it's open", () => {
    openLobby({ people: ["Night Owl", "Guest 4821"] });

    expect(lobbyLine().textContent).toBe(
      "Lobby 2 people here Night Owl, Guest 4821",
    );
  });

  it("opens and folds the panel", async () => {
    openLobby({ listChoice: null });
    const state = () => [
      lobbyLine().getAttribute("aria-expanded"),
      screen.queryByRole("list") !== null,
    ];
    const states = [state()];

    await userEvent.click(lobbyLine());
    states.push(state());
    await userEvent.click(lobbyLine());
    states.push(state());

    expect(states).toEqual([
      ["false", false],
      ["true", true],
      ["false", false],
    ]);
  });

  it("keeps the focus as the panel opens and folds", async () => {
    openLobby({ listChoice: null });
    lobbyLine().focus();
    const hasFocus = [];

    await userEvent.keyboard("{Enter}");
    hasFocus.push(document.activeElement === lobbyLine());
    await userEvent.keyboard("{Enter}");
    hasFocus.push(document.activeElement === lobbyLine());

    expect(hasFocus).toEqual([true, true]);
  });

  it("starts open when the lobby can't be drawn", () => {
    const { store } = openLobby({ listChoice: null });

    act(() => store.set(hasLobbySceneFailedAtom, true));

    expect(screen.queryByRole("list")).not.toBeNull();
  });

  it("keeps the way back to your seat", () => {
    openLobby({ seatTable: BLACKJACK, listChoice: null });

    expect(screen.queryByRole("button", { name: "Go back" })).not.toBeNull();
  });
});

it("points at a table while its row's key has the focus", () => {
  const { store } = openLobby();

  act(() => screen.getByRole("button", { name: "Join Roulette" }).focus());

  expect(store.get(pointedTableAtom)).toBe(ROULETTE);
});

function inviteRow(): HTMLElement {
  return screen.getByRole("button", { name: /^Invite friends/ });
}

/** The row's text, then that of the board's live regions. */
function inviteSays() {
  return [
    inviteRow().textContent,
    screen.getAllByRole("status").map(({ textContent }) => textContent),
  ];
}

/** Presses Invite friends in a browser that copies or doesn't. */
async function invite(writeText: (text: string) => Promise<void>) {
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const lobby = openLobby();
  await act(async () => inviteRow().click());
  return lobby;
}

describe("Invite friends", () => {
  it("has the lobby's code", () => {
    openLobby();

    expect(inviteRow().textContent).toBe(`Invite friends${LOBBY}`);
  });

  it("copies the lobby's link", async () => {
    const writeText = vi.fn(() => Promise.resolve());

    await invite(writeText);

    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      `${location.origin}/l/${LOBBY}`,
    );
  });

  it("says it copied, for a moment", async () => {
    vi.useFakeTimers();
    await invite(() => Promise.resolve());
    const before = inviteSays();

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect([before, inviteSays()]).toEqual([
      ["Invite friendsLink copied", ["", "Link copied"]],
      [`Invite friends${LOBBY}`, ["", ""]],
    ]);
  });

  it("opens the sheet with the link when the browser doesn't copy it", async () => {
    const { store } = await invite(() =>
      Promise.reject(new DOMException("NotAllowed")),
    );

    expect(store.get(tableDialogAtom)).toBe("invite");
  });
});

it("opens the other lobbies on their row", async () => {
  vi.stubGlobal("fetch", async () => new Response());
  const { store } = openLobby();

  await userEvent.click(screen.getByRole("button", { name: "Other lobbies" }));

  expect(store.get(tableDialogAtom)).toBe("lobbies");
});

it("has only its tables without an account", () => {
  openLobby({ hasAccount: false });

  expect(
    screen.getAllByRole("button").map(({ textContent }) => textContent),
  ).toEqual(["Lobby ", "Join", "Join"]);
});

describe("the way back to your seat", () => {
  it("leads to a table that isn't in this lobby", async () => {
    const { store } = openLobby({ seatTable: "main" });

    await userEvent.click(screen.getByRole("button", { name: "Go back" }));

    expect(store.get(tableSwitchAtom)?.table).toBe("main");
  });

  it("isn't there with no money at a table", () => {
    openLobby();

    expect(screen.queryByRole("button", { name: /^Go back/ })).toBeNull();
  });
});

/** What the board has with the lobby like this, and the keys on it. */
function board({
  seatTable,
  view,
  stopped = null,
}: {
  seatTable: string;
  view?: LobbyView;
  stopped?: StoppedStatus | null;
}) {
  const store = createStore();
  const lobby = fakeLobby();
  bindLobby(store, lobby.connection);
  store.set(currentTableAtom, null);
  store.set(seatTableAtom, seatTable);
  if (view !== undefined) {
    lobby.send(view);
  }
  if (stopped !== null) {
    lobby.status(stopped);
  }
  render(
    <Provider store={store}>
      <LobbyTables />
    </Provider>,
  );
  return {
    says: screen.queryByText(/Your credits are/)?.textContent,
    hasKey: screen.queryByRole("button", { name: "Go back" }) !== null,
  };
}

describe("the way back to your seat, out of the lobby", () => {
  it("has no key for a lobby's table before you're in the lobby", () => {
    expect(board({ seatTable: BLACKJACK })).toEqual({
      says: "Your credits are at the blackjack table. You can go back once you’re in the lobby.",
      hasKey: false,
    });
  });

  it("has a key for a table with a code", () => {
    expect(board({ seatTable: "ABC234" })).toEqual({
      says: "Your credits are at table ABC234.",
      hasKey: true,
    });
  });

  it("has a key while the lobby is stopped and has the table", () => {
    expect(
      board({
        seatTable: BLACKJACK,
        view: lobbyView(LOBBY),
        stopped: "openedElsewhere",
      }),
    ).toEqual({
      says: "Your credits are at the blackjack table.",
      hasKey: true,
    });
  });

  it("has no key for another lobby's table while the lobby is stopped", () => {
    expect(
      board({
        seatTable: "XYZ789-blackjack-1",
        view: lobbyView(LOBBY),
        stopped: "openedElsewhere",
      }).hasKey,
    ).toBe(false);
  });

  it("has a key for another lobby's table when a lobby turns you away", () => {
    expect(
      board({ seatTable: "XYZ789-blackjack-1", stopped: "lobbyFull" }),
    ).toEqual({
      says: "Your credits are at the blackjack table in another lobby.",
      hasKey: true,
    });
  });

  it("isn't there once you're signed out", () => {
    expect(
      board({ seatTable: "ABC234", stopped: "signedOut" }).says,
    ).toBeUndefined();
  });

  it("isn't there once you're banned", () => {
    expect(board({ seatTable: "ABC234", stopped: "banned" })).toEqual({
      says: "You can’t play on Gambaly. Your credits are kept.",
      hasKey: false,
    });
  });
});

it("has the focus once you're in the next lobby", () => {
  const { store, send } = openLobby();
  act(() => {
    store.set(isFocusOwedAtom, true);
    store.set(enterLobbyAtom, "ABC234");
  });

  act(() => send(lobbyView("ABC234")));

  expect(document.activeElement?.id).toBe(BAR_ID);
});

it("says why you're still in this lobby", () => {
  const { refuse } = openLobby();

  act(() => refuse("lobbyFull"));

  expect(
    screen.getAllByRole("status").map(({ textContent }) => textContent),
  ).toContain("That lobby is full. You’re still in this one.");
});

/** The board of a player who's in no lobby, with its text and keys. */
function refused(refusal: LobbyRefusal) {
  const lobby = openLobby();
  act(() => lobby.status(refusal));
  return {
    ...lobby,
    says: screen.getByRole("alert").textContent,
    keys: screen.getAllByRole("button").map(({ textContent }) => textContent),
  };
}

describe("a lobby that's turned you away", () => {
  it.each([
    [
      "lobbyFull",
      "This lobby is full",
      "Join another one, or come back in a few minutes.",
    ],
    [
      "lobbyGone",
      "There’s no lobby here",
      "The code may be wrong, or the lobby has closed.",
    ],
  ] as const)("says why, when it's %s", (refusal, title, reason) => {
    const { says, keys } = refused(refusal);

    expect([screen.getByRole("heading").textContent, says, keys]).toEqual([
      title,
      reason,
      ["Other lobbies", "Join any lobby"],
    ]);
  });

  it("says why before where your credits are", () => {
    board({ seatTable: "ABC234", stopped: "lobbyFull" });

    expect(
      screen.getAllByRole("button").map(({ textContent }) => textContent),
    ).toEqual(["Other lobbies", "Join any lobby", "Go back"]);
  });

  it("asks for any lobby on Join any lobby", async () => {
    const { store } = refused("lobbyFull");

    await userEvent.click(
      screen.getByRole("button", { name: "Join any lobby" }),
    );

    expect(store.get(tableSwitchAtom)).toMatchObject({
      lobby: null,
      table: null,
      status: "going",
    });
  });

  it("opens the other lobbies on its key", async () => {
    vi.stubGlobal("fetch", async () => new Response());
    const { store } = refused("lobbyFull");

    await userEvent.click(
      screen.getByRole("button", { name: "Other lobbies" }),
    );

    expect(store.get(tableDialogAtom)).toBe("lobbies");
  });

  it("offers to play as a guest once your session has ended", () => {
    const { store, status } = openLobby();
    status("signedOut");
    cleanup();

    render(
      <Provider store={store}>
        <LobbyTables />
      </Provider>,
    );

    expect([
      screen.queryByRole("button", { name: "Play as a guest" }) !== null,
      screen.queryByRole("list"),
    ]).toEqual([true, null]);
  });
});
