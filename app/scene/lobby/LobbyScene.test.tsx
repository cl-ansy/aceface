// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { Provider } from "jotai";
import { afterAll, afterEach, expect, it, vi } from "vitest";

import { fakeLobby, lobbyView } from "@/connection/testing/fakeLobby";
import { BottomBar } from "@/scene/blackjack/bar/BottomBar";
import LobbyScene from "@/scene/lobby/LobbyScene";
import { ui } from "@/scene/ui";
import { bindLobby } from "@/state/bindLobby";
import { landingAtom, warmTableAtom } from "@/state/lobbyScene";
import { currentTableAtom } from "@/state/table";
import { fakeClock, sharedTable, YOU } from "@/state/testing/sharedTable";

vi.hoisted(() => vi.resetModules());
// There's no canvas to draw any of it in.
vi.mock("@react-three/fiber", () => {
  const state = { gl: { shadowMap: {} }, get: () => state };
  return {
    useThree: <T,>(select: (three: typeof state) => T): T => select(state),
    invalidate: () => undefined,
  };
});
vi.mock("@/scene/common/lighting/TableLighting", () => ({
  EdgeLighting: () => null,
  TableLamp: () => null,
  LAMP_INTENSITY: 1,
}));
vi.mock("@/scene/common/meshes/gltf/useModelNodes", () => ({
  useModelNodes: () => ({}),
}));
vi.mock("@/scene/lobby/LobbyCamera", () => ({ LobbyCamera: () => null }));
vi.mock("@/scene/lobby/LobbyHall", () => ({ LobbyHall: () => null }));
vi.mock("@/scene/lobby/PickableTable", () => ({ PickableTable: () => null }));
vi.mock("@/scene/lobby/LowTable", () => ({ LowTable: () => null }));

const LOBBY = "K7M2QX";
const TABLE = "K7M2QX-blackjack-1";

fakeClock();
afterEach(cleanup);
afterAll(() => vi.resetModules());

const BAR = <BottomBar />;

/** You're seated at a lobby's table, with its bar after the lobby's labels in the HUD, as the page has them. */
function seatedInLobby() {
  const { store } = sharedTable({ seats: [YOU] });
  const lobby = fakeLobby();
  bindLobby(store, lobby.connection);
  lobby.send(lobbyView(LOBBY));
  store.set(currentTableAtom, TABLE);
  store.set(landingAtom, { table: TABLE, hasGlided: true });
  store.set(warmTableAtom, TABLE);
  render(
    <Provider store={store}>
      <ui.Out />
      <LobbyScene />
      <ui.In>{BAR}</ui.In>
    </Provider>,
  );
  return lobby;
}

it("leaves the bet you're building alone when the lobby won't have you back", () => {
  const { status } = seatedInLobby();
  fireEvent.click(screen.getByRole("button", { name: "Add 25" }));

  act(() => status("lobbyFull"));

  expect(screen.queryByRole("button", { name: "Bet 25" })).not.toBeNull();
});
