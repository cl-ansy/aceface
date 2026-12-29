// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { Provider } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { LobbyList } from "@/scene/common/panels/LobbyList";
import { tableDialogAtom } from "@/state/tableAtoms";
import {
  fakeClock,
  LANDED_MS,
  sharedTable,
  YOU,
} from "@/state/testing/sharedTable";

import type { OpenLobby } from "../../../../apiContract.ts";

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

/** You're seated, and pick Night Owls from a list where it was open. The server says this of it by now. */
async function pickFromSeat(now: ReadonlyArray<OpenLobby>) {
  const table = sharedTable({ seats: [YOU, 5] });
  table.wait(LANDED_MS);
  fetchStub.mockImplementation(async () =>
    Response.json({ lobbies: [NIGHT_OWLS] }),
  );
  table.store.set(tableDialogAtom, "lobbies");
  render(
    <Provider store={table.store}>
      <LobbyList />
    </Provider>,
  );
  await settle();
  fetchStub.mockImplementation(async () => Response.json({ lobbies: now }));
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
    const { connection, store } = await pickFromSeat(now);

    expect(screen.getByRole("alert").textContent).toContain(text);
    expect(connection.send).not.toHaveBeenCalled();
    expect(store.get(tableDialogAtom)).toBe("lobbies");
  },
);

it("leaves your seat for a lobby with room", async () => {
  const { connection } = await pickFromSeat([NIGHT_OWLS]);

  expect(connection.send).toHaveBeenCalledExactlyOnceWith(YOU, {
    type: "leave",
  });
});
