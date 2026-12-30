// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { afterEach, describe, expect, it } from "vitest";

import { BarBody } from "@/scene/common/hud/BarBody";
import { accountAtom } from "@/state/accountAtoms";
import { tableSwitchAtom } from "@/state/switching";
import { sharedRoulette, watchedRoulette } from "@/state/testing/rouletteTable";
import {
  BALANCE_CENTS,
  fakeClock,
  LANDED_SOON_MS,
  sharedTable,
  YOU,
} from "@/state/testing/sharedTable";

const ACCOUNT = {
  id: "guest-1",
  email: null,
  name: "Guest 4821",
  canPickName: false,
};

fakeClock();
afterEach(cleanup);

/** The Lobby button at this table, or null. */
function lobbyButton(store: Store, hasAccount = true) {
  store.set(accountAtom, hasAccount ? ACCOUNT : null);
  render(
    <Provider store={store}>
      <BarBody title={null}>{null}</BarBody>
    </Provider>,
  );
  return screen.queryByRole<HTMLButtonElement>("button", { name: "Lobby" });
}

describe("Lobby", () => {
  it.each([
    ["blackjack", () => sharedTable({ seats: [5], you: null })],
    ["roulette", () => watchedRoulette([1])],
  ])("goes to the lobby while you've no seat at %s", (_, table) => {
    const { store } = table();

    fireEvent.click(lobbyButton(store)!);

    expect(store.get(tableSwitchAtom)).toMatchObject({
      table: null,
      status: "going",
    });
  });

  it.each([
    ["blackjack", () => sharedTable({ seats: [YOU, 5] })],
    ["roulette", sharedRoulette],
  ])("isn't there in a seat at %s", (_, table) => {
    expect(lobbyButton(table().store)).toBeNull();
  });

  it("isn't there without an account", () => {
    const { store } = sharedTable({ seats: [5], you: null });

    expect(lobbyButton(store, false)).toBeNull();
  });

  it("isn't there before the table has said whether you've a seat", () => {
    expect(lobbyButton(createStore())).toBeNull();
  });

  it("is there once the connection has stopped, even in a seat", () => {
    const { store, status } = sharedTable({ seats: [YOU, 5] });

    status("openedElsewhere");

    expect(lobbyButton(store)?.getAttribute("aria-disabled")).toBe("false");
  });

  it("is off while you're on your way, and keeps the focus", () => {
    const { store, play } = sharedTable({ seats: [YOU, 5] });
    play({ type: "leave", seat: YOU });
    const button = lobbyButton(store)!;
    button.focus();

    fireEvent.click(button);

    expect([
      store.get(tableSwitchAtom)?.status,
      button.getAttribute("aria-disabled"),
      button.disabled,
      document.activeElement,
    ]).toEqual(["leaving", "true", false, button]);
  });

  it("goes once the money from the seat you left is back", () => {
    const { store, play, report, wait } = sharedTable({ seats: [YOU, 5] });
    play({ type: "leave", seat: YOU });
    fireEvent.click(lobbyButton(store)!);
    const before = store.get(tableSwitchAtom)?.status;

    report(BALANCE_CENTS);
    wait(LANDED_SOON_MS);

    expect([before, store.get(tableSwitchAtom)?.status]).toEqual([
      "leaving",
      "going",
    ]);
  });
});

it("keeps what it holds as Lobby comes, or its live regions would start over", () => {
  const { store, play } = sharedTable({ seats: [YOU, 5] });
  store.set(accountAtom, ACCOUNT);
  render(
    <Provider store={store}>
      <BarBody title={null}>
        <div role="status" />
      </BarBody>
    </Provider>,
  );
  const before = screen.getByRole("status");

  act(() => play({ type: "leave", seat: YOU }));

  expect([
    screen.queryByRole("button", { name: "Lobby" }) !== null,
    screen.getByRole("status") === before,
  ]).toEqual([true, true]);
});
