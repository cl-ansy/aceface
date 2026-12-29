// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterAll, afterEach, expect, it, vi } from "vitest";

import { fakeLobby } from "@/connection/testing/fakeLobby";
import TableScene from "@/scene/common/scenes/TableScene";
import { lobbyConnectionAtom } from "@/state/lobby";
import { hasLobbySceneFailedAtom, landingAtom } from "@/state/lobbyScene";
import { currentTableAtom } from "@/state/table";

vi.hoisted(() => vi.resetModules());
// There's no canvas to draw any of it in.
vi.mock("@/scene/common/cameras/TableCamera", () => ({
  default: () => <p>Its own camera</p>,
}));
vi.mock("@/scene/common/lighting/LampLighting", () => ({
  LampLighting: () => null,
}));
vi.mock("@/scene/common/room/RoomAlone", () => ({ RoomAlone: () => null }));
vi.mock("@/scene/lobby/WarmedUp", () => ({ WarmedUp: () => <p>The table</p> }));

afterAll(() => vi.resetModules());
afterEach(cleanup);

const IN_LOBBY = "K7M2QX-blackjack-1";
const WITH_NO_PLACE = "K7M2QX-roulette-7";

function openScene(table: string) {
  const store = createStore();
  store.set(lobbyConnectionAtom, fakeLobby().connection);
  store.set(currentTableAtom, table);
  render(
    <Provider store={store}>
      <TableScene controls={<p>Controls</p>}>{null}</TableScene>
    </Provider>,
  );
  return store;
}

it("gives a table the lobby has no place for a camera of its own", () => {
  openScene(WITH_NO_PLACE);

  expect(screen.queryByText("Its own camera")).not.toBeNull();
});

it("leaves a table in the lobby to the lobby's camera", () => {
  openScene(IN_LOBBY);

  expect(screen.queryByText("Its own camera")).toBeNull();
});

it("gives a table a camera of its own once the 3D lobby fails", () => {
  const store = openScene(IN_LOBBY);

  act(() => store.set(hasLobbySceneFailedAtom, true));

  expect(screen.queryByText("Its own camera")).not.toBeNull();
});

it("holds the controls until the camera has landed", () => {
  const store = openScene(IN_LOBBY);
  const before = screen.queryByText("Controls");

  act(() => store.set(landingAtom, { table: IN_LOBBY, hasGlided: true }));

  expect([before, screen.queryByText("Controls") !== null]).toEqual([
    null,
    true,
  ]);
});
