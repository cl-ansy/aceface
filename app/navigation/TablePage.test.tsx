// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ComponentType, ReactNode } from "react";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";

import { fakeLobby, lobbyView } from "@/connection/testing/fakeLobby";
import { LobbyPage } from "@/lobby/LobbyPage";
import { openTableAtom } from "@/navigation/openTable";
import { TablePage } from "@/navigation/TablePage";
import { ui } from "@/scene/ui";
import { bindLobby } from "@/state/bindLobby";
import { lobbyViewAtom } from "@/state/lobby";
import { currentTableAtom } from "@/state/table";

const canvas = vi.hoisted(() =>
  vi.fn<(props: { children: ReactNode }) => ReactNode>(),
);

vi.hoisted(() => vi.resetModules());
vi.mock("@/scene/Canvas", () => ({ default: canvas }));
vi.mock("@/scene/common/lighting/Reflections", () => ({ default: () => null }));
vi.mock("@/scene/common/lighting/LampLevel", () => ({ LampLevel: () => null }));
vi.mock("@/scene/lobby/LobbyScene", () => {
  throw new Error("A deploy replaced the file");
});

afterAll(() => vi.resetModules());

beforeEach(() => {
  canvas.mockReturnValue(null);
  vi.stubGlobal("fetch", async () => new Response());
  // React logs what a boundary catches.
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function Hud() {
  return <p>The HUD</p>;
}

function BrokenHud(): never {
  throw new Error("A bug in the HUD");
}

function openPage(Page: ComponentType) {
  const store = createStore();
  store.set(openTableAtom, { table: "main", Page });
  render(
    <Provider store={store}>
      <TablePage />
    </Provider>,
  );
  return store;
}

it("keeps the HUD up when the canvas fails", () => {
  canvas.mockImplementation(() => {
    throw new Error("A bug in the scene");
  });

  openPage(Hud);

  expect(screen.getByText("The HUD")).toBeDefined();
});

it("shows the crash screen when the HUD fails", () => {
  openPage(BrokenHud);

  expect(screen.getByRole("alert").textContent).toContain(
    "The table stopped working",
  );
});

it("takes the crash screen down at another table", () => {
  const store = openPage(BrokenHud);

  act(() => store.set(openTableAtom, { table: "roulette", Page: Hud }));

  expect(screen.queryByRole("alert")).toBeNull();
});

it("lists the lobby's tables when the canvas fails", () => {
  canvas.mockImplementation(() => {
    throw new Error("Error creating WebGL context.");
  });
  const store = createStore();
  store.set(currentTableAtom, null);
  store.set(lobbyViewAtom, lobbyView("K7M2QX"));
  store.set(openTableAtom, { table: null, Page: LobbyPage });

  render(
    <Provider store={store}>
      <TablePage />
    </Provider>,
  );

  expect([
    screen.queryByRole("button", { name: "Join Blackjack" }) !== null,
    screen.queryByRole("alert"),
  ]).toEqual([true, null]);
});

// Before any test that waits for the 3D lobby's file, since the page asks for it once.
it("says a lobby's table is being set up before the 3D lobby is there", () => {
  canvas.mockImplementation(({ children }) => children);
  const store = createStore();
  bindLobby(store, fakeLobby().connection);
  store.set(currentTableAtom, "K7M2QX-roulette-1");
  store.set(openTableAtom, { table: "K7M2QX-roulette-1", Page: ui.Out });

  render(
    <Provider store={store}>
      <TablePage />
    </Provider>,
  );

  expect(screen.queryByText("Setting up the table")).not.toBeNull();
});

it("opens the lobby's list when the 3D lobby doesn't load", async () => {
  canvas.mockImplementation(({ children }) => children);
  const store = createStore();
  const lobby = fakeLobby();
  bindLobby(store, lobby.connection);
  store.set(currentTableAtom, null);
  store.set(openTableAtom, { table: null, Page: LobbyPage });
  lobby.send(lobbyView("K7M2QX"));

  render(
    <Provider store={store}>
      <TablePage />
    </Provider>,
  );

  expect(
    await screen.findByRole("button", { name: "Join Blackjack" }),
  ).toBeDefined();
});

it("says a table can't be drawn, without another try, once the lobby had no WebGL", () => {
  canvas.mockImplementation(() => {
    throw new Error("Error creating WebGL context.");
  });
  const store = createStore();
  store.set(openTableAtom, { table: null, Page: () => null });
  render(
    <Provider store={store}>
      <TablePage />
    </Provider>,
  );
  const triesInLobby = canvas.mock.calls.length;

  act(() => store.set(openTableAtom, { table: "main", Page: Hud }));

  expect([
    screen.getByRole("alert").textContent?.includes("WebGL"),
    screen.queryByText("The HUD") !== null,
    canvas.mock.calls.length,
  ]).toEqual([true, true, triesInLobby]);
});
