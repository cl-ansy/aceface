// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { JoinLobby } from "@/scene/common/panels/JoinLobby";
import { tableSwitchAtom } from "@/state/switching";

const NIGHT_OWLS = {
  code: "ABC234",
  name: "Night Owls",
  games: ["blackjack", "roulette"],
  people: 0,
  freeSeats: 15,
  isFull: false,
};

const fetchStub = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchStub.mockReset();
  vi.stubGlobal("fetch", fetchStub);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Types into the code's field and sends it. */
async function join(typed: string): Promise<Store> {
  const store = createStore();
  render(
    <Provider store={store}>
      <JoinLobby listed={[]} />
    </Provider>,
  );
  const user = userEvent.setup();
  await user.type(screen.getByRole("textbox", { name: "Code" }), typed);
  await user.click(screen.getByRole("button", { name: "Join" }));
  return store;
}

it("goes to the lobby of the code you type", async () => {
  fetchStub.mockResolvedValue(Response.json({ lobbies: [NIGHT_OWLS] }));

  const store = await join(" abc234 ");

  await vi.waitFor(() =>
    expect(store.get(tableSwitchAtom)?.lobby).toBe("ABC234"),
  );
  expect(fetchStub.mock.calls[0]?.[0]).toBe("/api/lobbies?code=abc234");
});

it("says when no lobby has the code, and keeps you where you are", async () => {
  fetchStub.mockResolvedValue(Response.json({ lobbies: [] }));

  const store = await join("ZZZ999");

  expect(
    await screen.findByText("No lobby has that code. Check it and try again."),
  ).toBeDefined();
  expect(store.get(tableSwitchAtom)).toBeNull();
});

it("has its key off until there's a code", async () => {
  await join(" ");

  expect(screen.getByRole("button", { name: "Join" })).toHaveProperty(
    "disabled",
    true,
  );
  expect(fetchStub).not.toHaveBeenCalled();
});
