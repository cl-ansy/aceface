// @vitest-environment happy-dom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { PerspectiveCamera } from "three";
import { afterEach, describe, expect, it } from "vitest";

import {
  fakeLobby,
  lobbyTable,
  lobbyView,
} from "@/connection/testing/fakeLobby";
import { ARRIVAL_VIEWS } from "@/lib/lobby";
import { TableLabels } from "@/lobby/TableLabels";
import { bindLobby } from "@/state/bindLobby";
import { seatTableAtom } from "@/state/lobby";
import {
  landingAtom,
  listChoiceAtom,
  pointedTableAtom,
} from "@/state/lobbyScene";
import { tableSwitchAtom } from "@/state/switching";
import { currentTableAtom } from "@/state/table";

import type { LobbyTableView } from "../../apiContract.ts";

const CODE = "K7M2QX";
const BLACKJACK = "K7M2QX-blackjack-1";
const SIZE = { width: 1440, height: 900, top: 0, left: 0 };

afterEach(cleanup);

/** The camera where you arrive. */
function arrivedCamera(): PerspectiveCamera {
  const { position, target } = ARRIVAL_VIEWS.wide;
  const camera = new PerspectiveCamera(50, SIZE.width / SIZE.height);
  camera.position.set(position.x, position.y, position.z);
  camera.lookAt(target.x, target.y, target.z);
  return camera;
}

function openLobby(
  tables: ReadonlyArray<LobbyTableView>,
  seatTable: string | null = null,
) {
  const store = createStore();
  const lobby = fakeLobby();
  bindLobby(store, lobby.connection);
  store.set(currentTableAtom, null);
  store.set(seatTableAtom, seatTable);
  store.set(landingAtom, { table: null, hasGlided: false });
  lobby.send(lobbyView(CODE, { tables }));
  const camera = arrivedCamera();
  render(
    <Provider store={store}>
      <TableLabels getThree={() => ({ camera, size: SIZE })} />
    </Provider>,
  );
  return store;
}

function seated(count: number): LobbyTableView["taken"] {
  return Array.from({ length: count }, (_, index) => ({
    seat: index + 1,
    name: `Guest ${4821 + index}`,
    betCents: 0,
  }));
}

/** What the only label says, and its key. */
function label() {
  const item = screen.getByRole("listitem");
  return [
    item.textContent,
    within(item).queryByRole("button")?.getAttribute("aria-label") ?? null,
  ];
}

it.each<
  [string, Partial<LobbyTableView>, string | null, [string, string | null]]
>([
  [
    "joins a table with room",
    { taken: seated(3) },
    null,
    ["BlackjackMin 54 seats freeJoin", "Join Blackjack"],
  ],
  [
    "counts one seat",
    { taken: seated(6) },
    null,
    ["BlackjackMin 51 seat freeJoin", "Join Blackjack"],
  ],
  [
    "watches a full one",
    { taken: seated(7) },
    null,
    ["BlackjackMin 5No seats freeWatch", "Watch Blackjack"],
  ],
  [
    "has no key at a closing one",
    { isClosing: true },
    null,
    ["BlackjackMin 57 seats freeClosing", null],
  ],
  [
    "goes back to yours",
    { taken: seated(7) },
    BLACKJACK,
    ["BlackjackMin 5No seats freeGo back", "Go back to Blackjack"],
  ],
])("%s", (_, table, seatTable, expected) => {
  openLobby([lobbyTable(BLACKJACK, table)], seatTable);

  expect(label()).toEqual(expected);
});

it("goes to its table", async () => {
  const store = openLobby([lobbyTable(BLACKJACK)]);

  await userEvent.click(screen.getByRole("button", { name: "Join Blackjack" }));

  expect(store.get(tableSwitchAtom)?.table).toBe(BLACKJACK);
});

it("leaves out a table the lobby has no place for", () => {
  openLobby([lobbyTable(BLACKJACK), lobbyTable("K7M2QX-roulette-7")]);

  expect(
    screen.getAllByRole("heading").map((title) => title.textContent),
  ).toEqual(["Blackjack"]);
});

it("points at its table while its key has the focus", async () => {
  const store = openLobby([lobbyTable(BLACKJACK)]);
  store.sub(pointedTableAtom, () => undefined);

  await userEvent.tab();

  expect(store.get(pointedTableAtom)).toBe(BLACKJACK);
});

describe("aren't there", () => {
  it.each([
    [
      "while the list is open",
      (store: ReturnType<typeof createStore>) =>
        store.set(listChoiceAtom, true),
    ],
    [
      "while the camera is on its way",
      (store: ReturnType<typeof createStore>) => store.set(landingAtom, null),
    ],
  ])("%s", (_, change) => {
    const store = openLobby([lobbyTable(BLACKJACK)]);

    act(() => change(store));

    expect(screen.queryByRole("list")).toBeNull();
  });
});
