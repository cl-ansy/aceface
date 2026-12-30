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
import { tableDialogAtom } from "@/state/tableAtoms";
import {
  fakeClock,
  LANDED_MS,
  sharedTable,
  YOU,
} from "@/state/testing/sharedTable";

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

/** You're seated, and pick Night Owls from a list where it was open. The server answers this about it by now. */
async function pickFromSeat(answer: Promise<Response>) {
  const table = sharedTable({ seats: [YOU, 5] });
  table.wait(LANDED_MS);
  fetchStub.mockImplementation(async () =>
    Response.json({ lobbies: [NIGHT_OWLS] }),
  );
  table.store.set(tableDialogAtom, "lobbies");
  render(
    <Provider store={table.store}>
      <RefreshLobbies />
      <LobbyList />
    </Provider>,
  );
  await settle();
  fetchStub.mockImplementation(async () => (await answer).clone());
  fireEvent.click(screen.getByRole("button", { name: /^Join Night Owls/ }));
  await settle();
  return table;
}

it.each([
  ["full", [{ ...NIGHT_OWLS, isFull: true }], "That lobby is full."],
  ["closed", [], "That lobby isn’t open."],
])(
  "keeps your seat and says why when the lobby you pick is %s",
  async (_name, now, text) => {
    const { connection, store } = await pickFromSeat(lobbiesAnswer(now));

    expect(screen.getByRole("alert").textContent).toContain(text);
    expect(connection.send).not.toHaveBeenCalled();
    expect(store.get(tableDialogAtom)).toBe("lobbies");
  },
);

it.each([
  ["full", [{ ...NIGHT_OWLS, isFull: true }]],
  ["closed", []],
])(
  "gives the focus to Refresh when the lobby you pick is %s",
  async (_name, now) => {
    await pickFromSeat(lobbiesAnswer(now));

    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Refresh" }),
    );
  },
);

it("takes down a row's failure on Refresh", async () => {
  await pickFromSeat(lobbiesAnswer([{ ...NIGHT_OWLS, isFull: true }]));

  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));

  expect(screen.queryByRole("alert")).toBeNull();
});

it("keeps the focus on Refresh, off, while the list loads", async () => {
  await pickFromSeat(lobbiesAnswer([NIGHT_OWLS]));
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
  await pickFromSeat(lookup.promise);

  expect(
    screen.getByRole("button", { name: /^Join Night Owls/ }),
  ).toHaveProperty("disabled", false);
});

it("leaves your seat for a lobby with room", async () => {
  const { connection } = await pickFromSeat(lobbiesAnswer([NIGHT_OWLS]));

  expect(connection.send).toHaveBeenCalledExactlyOnceWith(YOU, {
    type: "leave",
  });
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
