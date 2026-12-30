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
import { afterEach, expect, it, vi } from "vitest";

import { fakeConnection } from "@/connection/testing/fakeConnection";
import { BAR_ID } from "@/lib/barFocus";
import { BottomBar } from "@/scene/blackjack/bar/BottomBar";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import { BarStandIn } from "@/scene/common/hud/BarStandIn";
import { accountAtom } from "@/state/accountAtoms";
import { bindTableConnection } from "@/state/bindTableConnection";
import { tableSwitchAtom } from "@/state/switching";
import { LINK_NOTICE_DELAY_MS } from "@/state/table";
import { fakeClock, sharedTable, YOU } from "@/state/testing/sharedTable";

const ACCOUNT = {
  id: "guest-1",
  email: null,
  name: "Guest 4821",
  canPickName: false,
};

fakeClock();
afterEach(cleanup);

const hasLobby = () => screen.queryByRole("button", { name: "Lobby" }) !== null;
const bars = () => document.querySelectorAll(`#${BAR_ID}`).length;

/** The HUD with the scene failed or loading, and then loaded. */
function openHud(store: Store) {
  store.set(accountAtom, ACCOUNT);
  const hud = (isLoaded: boolean) => (
    <Provider store={store}>
      {isLoaded && <BottomBar />}
      <BarStandIn className="" />
    </Provider>
  );
  const { rerender } = render(hud(false));
  return { loadScene: () => rerender(hud(true)) };
}

/** A table that never answers. */
function silentTable(): Store {
  const store = createStore();
  const { connection, status } = fakeConnection();
  bindTableConnection(
    store,
    connection,
    createTimeline({ onWake: () => undefined }),
  );
  status("connecting");
  return store;
}

it("has Lobby once connecting takes too long", () => {
  openHud(silentTable());

  act(() => {
    vi.advanceTimersByTime(LINK_NOTICE_DELAY_MS);
  });

  expect(hasLobby()).toBe(true);
});

it("goes to the lobby from a table that never answered", () => {
  const store = silentTable();
  openHud(store);
  act(() => {
    vi.advanceTimersByTime(LINK_NOTICE_DELAY_MS);
  });

  fireEvent.click(screen.getByRole("button", { name: "Lobby" }));

  expect(store.get(tableSwitchAtom)).toMatchObject({
    table: null,
    status: "going",
  });
});

it("has no Lobby before that, since you may have a seat", () => {
  openHud(silentTable());

  act(() => {
    vi.advanceTimersByTime(LINK_NOTICE_DELAY_MS - 1);
  });

  expect([bars(), hasLobby()]).toEqual([1, false]);
});

it("has Lobby with no seat and the scene failed", () => {
  openHud(sharedTable({ seats: [5], you: null }).store);

  expect(hasLobby()).toBe(true);
});

it("has no Lobby in a seat with the scene failed", () => {
  openHud(sharedTable({ seats: [YOU, 5] }).store);

  expect(hasLobby()).toBe(false);
});

it("has Lobby at a missing table, where the bar that says so isn't there", () => {
  const { store, status } = sharedTable({ seats: [5], you: null });
  status("tableMissing");

  openHud(store);

  expect(hasLobby()).toBe(true);
});

it("gives its place to the table's bar", () => {
  const { loadScene } = openHud(sharedTable({ seats: [5], you: null }).store);

  loadScene();

  expect([
    bars(),
    screen.getAllByRole("button", { name: "Lobby" }).length,
  ]).toEqual([1, 1]);
});

it("gives its focus to the table's bar", () => {
  const { loadScene } = openHud(sharedTable({ seats: [5], you: null }).store);
  screen.getByRole("button", { name: "Lobby" }).focus();

  loadScene();

  expect(document.activeElement).toBe(
    screen.getByRole("region", { name: "Your seat" }),
  );
});
