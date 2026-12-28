// @vitest-environment happy-dom
import { act, cleanup, render } from "@testing-library/react";
import { RouterProvider } from "@tanstack/react-router";
import { Provider } from "jotai";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";

import { createTableRouter } from "@/navigation/router";
import { rejectionAtom, switchTableAtom } from "@/state/blackjackAtoms";
import { sharedRoulette } from "@/state/testing/rouletteTable";
import {
  BALANCE_CENTS,
  bet,
  fakeClock,
  LANDED_MS,
  LANDED_SOON_MS,
  sharedTable,
  YOU,
} from "@/state/testing/sharedTable";

const OTHER_TABLE = "ABC234";
const OTHER_PATH = "/t/ABC234";

vi.hoisted(() => vi.resetModules());
vi.mock("@/scene/Canvas", () => ({ default: () => null }));

afterAll(() => vi.resetModules());

fakeClock();

let router: ReturnType<typeof createTableRouter> | null = null;

beforeEach(() => {
  history.replaceState(null, "", "/");
});

afterEach(() => {
  cleanup();
  router?.history.destroy();
  router = null;
});

/** Lets the router and the browser's history finish what they've started. */
async function settle(): Promise<void> {
  await act(() => vi.advanceTimersByTimeAsync(100));
}

/** A tab whose first page is this store's table, with every table it opens, oldest first. */
async function openTab({
  store,
}: Pick<ReturnType<typeof sharedTable>, "store">) {
  const opened: Array<string> = [];
  const made = createTableRouter(store, (table) => {
    if (opened.at(-1) !== table) {
      opened.push(table);
    }
  });
  router = made;
  render(
    <Provider store={store}>
      <RouterProvider router={made} />
    </Provider>,
  );
  await settle();
  return {
    opened,
    async press(move: "back" | "forward") {
      history[move]();
      await settle();
    },
  };
}

/** You've come from the main table to one where you have no seat. */
async function atSecondTable() {
  const table = sharedTable({ seats: [5], you: null });
  const tab = await openTab(table);
  table.store.set(switchTableAtom, OTHER_TABLE);
  await settle();
  return { ...table, ...tab };
}

/** The same, and you've sat down there. */
async function seatedAtSecondTable() {
  const table = await atSecondTable();
  table.seatYou(YOU);
  table.report(0);
  table.wait(LANDED_MS);
  return table;
}

it("opens the table at the tab's address", async () => {
  const { opened } = await openTab(sharedTable({ seats: [5], you: null }));

  expect(opened).toEqual(["main"]);
});

it("opens a table for an address with a broken escape", async () => {
  history.replaceState(null, "", "/t/%");

  const { opened } = await openTab(sharedTable({ seats: [5], you: null }));

  expect(opened).toEqual(["%"]);
});

it("changes the address and opens the table you switch to", async () => {
  const { opened } = await atSecondTable();

  expect([location.pathname, opened]).toEqual([
    OTHER_PATH,
    ["main", OTHER_TABLE],
  ]);
});

it("opens the last table on Back with no seat to leave", async () => {
  const { opened, press } = await atSecondTable();

  await press("back");

  expect([location.pathname, opened.at(-1)]).toEqual(["/", "main"]);
});

it("keeps the address on Back with a bet out", async () => {
  const { opened, press, play, wait } = await seatedAtSecondTable();
  play(bet(YOU));
  wait(LANDED_MS);

  await press("back");

  expect([location.pathname, opened.at(-1)]).toEqual([OTHER_PATH, OTHER_TABLE]);
});

it("says what's in the way of Back", async () => {
  const { store, press, play, wait } = await seatedAtSecondTable();
  play(bet(YOU));
  wait(LANDED_MS);

  await press("back");

  expect(store.get(rejectionAtom)?.reason).toBe("handInTheWay");
});

it("says it again the next time", async () => {
  const { store, press, play, wait } = await seatedAtSecondTable();
  play(bet(YOU));
  wait(LANDED_MS);
  await press("back");
  const first = store.get(rejectionAtom)?.id ?? 0;

  await press("back");

  expect(store.get(rejectionAtom)?.id).toBe(first + 1);
});

it("holds Back while the ball rolls", async () => {
  const table = sharedRoulette();
  history.replaceState({ __TSR_index: 0, key: "first" }, "", "/");
  history.pushState({ __TSR_index: 1, key: "second" }, "", "/t/roulette");
  const { press } = await openTab(table);
  await table.otherBets();
  await table.lock();

  await press("back");

  expect([location.pathname, table.store.get(rejectionAtom)?.reason]).toEqual([
    "/t/roulette",
    "ballRolling",
  ]);
});

it("leaves your seat on Back, with the address where it was", async () => {
  const { connection, press } = await seatedAtSecondTable();

  await press("back");

  expect([location.pathname, vi.mocked(connection.send).mock.calls]).toEqual([
    OTHER_PATH,
    [[YOU, { type: "leave" }]],
  ]);
});

it("goes back once your wallet has the money", async () => {
  const { opened, press, play, report, wait } = await seatedAtSecondTable();
  await press("back");

  play({ type: "leave", seat: YOU });
  report(BALANCE_CENTS);
  wait(LANDED_SOON_MS);
  await settle();

  expect([location.pathname, opened.at(-1)]).toEqual(["/", "main"]);
});

it("leaves once for two Backs", async () => {
  const { connection, press } = await seatedAtSecondTable();
  await press("back");

  await press("back");

  expect(connection.send).toHaveBeenCalledOnce();
});

it("goes forward once your wallet has the money", async () => {
  const table = await atSecondTable();
  await table.press("back");
  table.seatYou(YOU);
  table.report(0);
  table.wait(LANDED_MS);
  await table.press("forward");
  const heldAt = location.pathname;

  table.play({ type: "leave", seat: YOU });
  table.report(BALANCE_CENTS);
  table.wait(LANDED_SOON_MS);
  await settle();

  expect([heldAt, location.pathname]).toEqual(["/", OTHER_PATH]);
});
