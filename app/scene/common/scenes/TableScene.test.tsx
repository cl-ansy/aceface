// @vitest-environment happy-dom
import { use } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterAll, afterEach, expect, it, vi } from "vitest";

import { fakeLobby } from "@/connection/testing/fakeLobby";
import { nearness } from "@/scene/common/lighting/lampLevel";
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
const room = vi.hoisted(() => ({ Room: (): null => null }));
vi.mock("@/scene/common/room/Room", () => ({ Room: () => <room.Room /> }));
vi.mock("@/scene/canvasFailure", () => ({ reportFailure: vi.fn() }));
vi.mock("@/scene/lobby/WarmedUp", () => ({ WarmedUp: () => <p>The table</p> }));

afterAll(() => vi.resetModules());
afterEach(() => {
  cleanup();
  room.Room = () => null;
  nearness.value = 0;
  vi.restoreAllMocks();
});

const IN_LOBBY = "K7M2QX-blackjack-1";
const WITH_NO_PLACE = "K7M2QX-roulette-7";

function openScene(table: string) {
  const store = createStore();
  store.set(lobbyConnectionAtom, fakeLobby().connection);
  store.set(currentTableAtom, table);
  render(
    <Provider store={store}>
      <TableScene controls={<p>Controls</p>}>
        <p>Its own model</p>
      </TableScene>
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

function FailedRoom(): never {
  throw new Error("Room.glb: 503");
}

const { promise: UNFINISHED_LOAD } = Promise.withResolvers<null>();

function LoadingRoom(): null {
  return use(UNFINISHED_LOAD);
}

it("shows a table whose room failed to load", () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  room.Room = FailedRoom;

  openScene(WITH_NO_PLACE);

  expect(screen.queryByText("Its own model")).not.toBeNull();
});

it("shows a table while its room loads", () => {
  room.Room = LoadingRoom;

  openScene(WITH_NO_PLACE);

  expect(screen.queryByText("Its own model")).not.toBeNull();
});

it("lights a table as at a seat before its room is in", () => {
  room.Room = LoadingRoom;

  openScene(WITH_NO_PLACE);

  expect(nearness.value).toBe(1);
});
