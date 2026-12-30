// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { LobbyList } from "@/scene/common/panels/LobbyList";
import { RefreshLobbies } from "@/scene/common/panels/RefreshLobbies";
import { TableDialog } from "@/scene/common/panels/TableDialog";
import { tableSwitchAtom } from "@/state/switching";
import { tableDialogAtom } from "@/state/tableAtoms";
import { currentTableAtom } from "@/state/table";
import { fakeClock } from "@/state/testing/sharedTable";

import type { OpenLobby } from "../../../../apiContract.ts";

const FIRST_LOAD_TIMEOUT_MS = 4000;
const NIGHT_OWLS: OpenLobby = {
  code: "ABC234",
  name: "Night Owls",
  games: ["blackjack", "roulette"],
  people: 4,
  freeSeats: 11,
  isFull: false,
};

const fetchStub = vi.fn<typeof fetch>();

fakeClock();

beforeEach(() => {
  fetchStub.mockReset();
  vi.stubGlobal("fetch", fetchStub);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function settle(): Promise<void> {
  await act(() => vi.advanceTimersByTimeAsync(0));
}

async function lobbiesAnswer(
  lobbies: ReadonlyArray<OpenLobby>,
): Promise<Response> {
  return Response.json({ lobbies });
}

/** You're in a lobby, and pick Night Owls from a list where it was open. The server answers this about it by now. */
async function pickNightOwls(answer: Promise<Response>) {
  const store = createStore();
  store.set(currentTableAtom, null);
  fetchStub.mockImplementation(async () =>
    Response.json({ lobbies: [NIGHT_OWLS] }),
  );
  store.set(tableDialogAtom, "lobbies");
  render(
    <Provider store={store}>
      <RefreshLobbies />
      <LobbyList />
    </Provider>,
  );
  await settle();
  fetchStub.mockImplementation(async () => (await answer).clone());
  fireEvent.click(screen.getByRole("button", { name: /^Join Night Owls/ }));
  await settle();
  return store;
}

it.each([
  ["full", [{ ...NIGHT_OWLS, isFull: true }], "That lobby is full."],
  ["closed", [], "That lobby isn’t open."],
])(
  "keeps you where you are and says why when the lobby you pick is %s",
  async (_name, now, text) => {
    const store = await pickNightOwls(lobbiesAnswer(now));

    expect(screen.getByRole("alert").textContent).toContain(text);
    expect(store.get(tableSwitchAtom)).toBeNull();
    expect(store.get(tableDialogAtom)).toBe("lobbies");
  },
);

it.each([
  ["full", [{ ...NIGHT_OWLS, isFull: true }]],
  ["closed", []],
])(
  "gives the focus to Refresh when the lobby you pick is %s",
  async (_name, now) => {
    await pickNightOwls(lobbiesAnswer(now));

    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Refresh" }),
    );
  },
);

it("takes down a row's failure on Refresh", async () => {
  await pickNightOwls(lobbiesAnswer([{ ...NIGHT_OWLS, isFull: true }]));

  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));

  expect(screen.queryByRole("alert")).toBeNull();
});

it("keeps the focus on Refresh, off, while the list loads", async () => {
  await pickNightOwls(lobbiesAnswer([NIGHT_OWLS]));
  fetchStub.mockClear();
  fetchStub.mockReturnValue(Promise.withResolvers<Response>().promise);
  const refresh = screen.getByRole("button", { name: "Refresh" });
  refresh.focus();

  fireEvent.click(refresh);
  fireEvent.click(refresh);

  expect([
    document.activeElement,
    refresh.getAttribute("aria-disabled"),
    fetchStub.mock.calls.length,
  ]).toEqual([refresh, "true", 1]);
});

it("keeps a row's key on while its lobby is looked up", async () => {
  const lookup = Promise.withResolvers<Response>();
  await pickNightOwls(lookup.promise);

  expect(
    screen.getByRole("button", { name: /^Join Night Owls/ }),
  ).toHaveProperty("disabled", false);
});

it("goes to a lobby with room", async () => {
  const store = await pickNightOwls(lobbiesAnswer([NIGHT_OWLS]));

  expect(store.get(tableSwitchAtom)?.lobby).toBe(NIGHT_OWLS.code);
});

it("opens the sheet that hosts a lobby on Host your own", async () => {
  vi.useRealTimers();
  fetchStub.mockImplementation(() => lobbiesAnswer([NIGHT_OWLS]));
  const store = createStore();
  store.set(tableDialogAtom, "lobbies");
  render(
    <Provider store={store}>
      <TableDialog />
    </Provider>,
  );

  fireEvent.click(
    await screen.findByRole(
      "button",
      { name: "Host your own" },
      { timeout: FIRST_LOAD_TIMEOUT_MS },
    ),
  );

  expect(
    screen.getByRole("dialog", { name: "Host a lobby" }).textContent,
  ).toContain("Create an account to host a lobby.");
});
