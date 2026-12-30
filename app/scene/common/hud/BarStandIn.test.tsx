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
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { fakeConnection } from "@/connection/testing/fakeConnection";
import { BAR_ID } from "@/lib/barFocus";
import { BottomBar } from "@/scene/blackjack/bar/BottomBar";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import { BarStandIn, SCENE_LATE_MS } from "@/scene/common/hud/BarStandIn";
import { SceneFailed } from "@/scene/common/scenes/SceneFailed";
import { accountAtom } from "@/state/accountAtoms";
import { bindTableConnection } from "@/state/bindTableConnection";
import { tableSwitchAtom } from "@/state/switching";
import { LINK_NOTICE_DELAY_MS } from "@/state/table";
import { sharedRoulette } from "@/state/testing/rouletteTable";
import {
  BALANCE_CENTS,
  fakeClock,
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

const hasLobby = () => screen.queryByRole("button", { name: "Lobby" }) !== null;
const bars = () => document.querySelectorAll(`#${BAR_ID}`).length;

/** The HUD while the scene loads, once it has failed, and once it's there. */
function openHud(store: Store) {
  store.set(accountAtom, ACCOUNT);
  const hud = (scene: ReactNode) => (
    <Provider store={store}>
      {scene}
      <BarStandIn className="" />
    </Provider>
  );
  const { rerender } = render(hud(null));
  return {
    failScene: () => rerender(hud(<SceneFailed />)),
    tryAgain: () => rerender(hud(null)),
    loadScene: () => rerender(hud(<BottomBar />)),
  };
}

const wait = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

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
  const { failScene } = openHud(sharedTable({ seats: [5], you: null }).store);

  failScene();

  expect(hasLobby()).toBe(true);
});

it("has Lobby in a seat with the scene failed", () => {
  const { failScene } = openHud(sharedTable({ seats: [YOU, 5] }).store);

  failScene();

  expect(hasLobby()).toBe(true);
});

it("has Lobby in a seat once the scene is so late that it may have hung", () => {
  openHud(sharedTable({ seats: [YOU, 5] }).store);

  void wait(SCENE_LATE_MS);

  expect(hasLobby()).toBe(true);
});

it("has no Lobby in a seat while the table loads", () => {
  openHud(sharedTable({ seats: [YOU, 5] }).store);

  void wait(SCENE_LATE_MS - 1);

  expect(hasLobby()).toBe(false);
});

it("has no Lobby in a seat once the table is there", () => {
  const { loadScene } = openHud(sharedTable({ seats: [YOU, 5] }).store);

  loadScene();
  void wait(SCENE_LATE_MS);

  expect(hasLobby()).toBe(false);
});

it("has no Lobby in a seat while a failed table is tried again", () => {
  const { failScene, tryAgain } = openHud(
    sharedTable({ seats: [YOU, 5] }).store,
  );
  failScene();

  tryAgain();

  expect(hasLobby()).toBe(false);
});

const pressLobby = () =>
  fireEvent.click(screen.getByRole("button", { name: "Lobby" }));

it("leaves a blackjack seat for the lobby with the scene failed", () => {
  const table = sharedTable({ seats: [YOU, 5] });
  table.timeline.setInstant("noScene", true, performance.now());
  openHud(table.store).failScene();

  pressLobby();
  expect(table.connection.send).toHaveBeenCalledExactlyOnceWith(YOU, {
    type: "leave",
  });
  act(() => {
    table.play({ type: "leave", seat: YOU });
    table.report(BALANCE_CENTS);
  });

  expect(table.store.get(tableSwitchAtom)?.status).toBe("going");
});

it("leaves a roulette seat for the lobby with the scene failed", async () => {
  const table = sharedRoulette({ hasScene: false });
  openHud(table.store).failScene();

  pressLobby();
  expect(table.sent()).toEqual([{ type: "leave" }]);
  await act(async () => {
    await table.answer();
    table.report({});
  });

  expect(table.store.get(tableSwitchAtom)?.status).toBe("going");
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
