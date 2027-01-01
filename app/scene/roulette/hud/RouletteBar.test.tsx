// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { Provider } from "jotai";
import type { Store } from "jotai";
import { afterEach, expect, it, vi } from "vitest";

import { SPOTS } from "@aceface/engine/roulette";
import type { Pocket } from "@aceface/engine/roulette";

import { stubLocalStorage } from "@/lib/testing/fakeStorage";
import { RouletteBar } from "@/scene/roulette/hud/RouletteBar";
import { SHORTCUTS } from "@/scene/roulette/hud/shortcuts";
import {
  BALL_LANDS_MS,
  WATCH_LANDED_MS,
} from "@/scene/roulette/timeline/timing";
import { placeChipAtom, pointerSpotAtom } from "@/state/rouletteBets";
import { accountAtom } from "@/state/accountAtoms";
import { betsDialogAtom } from "@/state/betsDialogAtom";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";
import {
  rouletteTable,
  sharedRoulette,
  watchedRoulette,
} from "@/state/testing/rouletteTable";
import { isWheelInViewAtom } from "@/state/rouletteAtoms";
import { phoneViewportAtom } from "@/state/phoneViewport";
import { isSoundMutedAtom } from "@/state/soundSettings";
import { lostSeatAtom } from "@/state/table";
import { fakeClock } from "@/state/testing/sharedTable";
import { isWalletHeldAtom } from "@/state/wallet";

const KEYS = ["Undo", "Clear", "Repeat", "Spin"] as const;
const SEAT_KEYS = ["Leave", "Join"] as const;
type Key = (typeof KEYS)[number] | (typeof SEAT_KEYS)[number];

const LETTERS: Readonly<Record<Key, string>> = {
  Undo: "u",
  Clear: "c",
  Repeat: "r",
  Spin: "s",
  Leave: "l",
  Join: "j",
};

fakeClock();
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const key = (name: Key) => screen.getByRole("button", { name });
const canPress = (name: Key) =>
  key(name).getAttribute("aria-disabled") !== "true";
const statuses = () =>
  screen.getAllByRole("status").map(({ textContent }) => textContent);
const says = (text: string) => screen.queryByText(text) !== null;

type Table = {
  readonly store: Store;
  readonly wait: (ms: number) => Promise<void>;
};

/** The bar at this table, with what a player does at it. */
function shownBar<T extends Table>(table: T) {
  render(
    <Provider store={table.store}>
      <RouletteBar />
    </Provider>,
  );
  const wait = (ms: number) => act(() => table.wait(ms));
  async function place(...spotIds: ReadonlyArray<string>) {
    act(() => {
      for (const spotId of spotIds) {
        table.store.set(placeChipAtom, spotId);
      }
    });
    await wait(0);
  }
  return {
    ...table,
    wait,
    place,
    async press(name: Key) {
      fireEvent.click(key(name));
      await wait(0);
    },
    async type(letter: string, init: KeyboardEventInit = {}) {
      fireEvent.keyDown(window, { key: letter, ...init });
      await wait(0);
    },
    aim(spotId: string | null) {
      const spot = SPOTS.find(({ id }) => id === spotId) ?? null;
      act(() => table.store.set(pointerSpotAtom, spot));
    },
  };
}

async function localBar(pocket: Pocket = "17") {
  const table = await rouletteTable(pocket);
  return { ...shownBar(table), send: vi.spyOn(table.connection, "send") };
}

it("says nothing before anything is down, with its live regions there", async () => {
  await localBar();

  expect(new Set(statuses())).toEqual(new Set([""]));
});

it("has every key off before anything is down", async () => {
  await localBar();

  expect(KEYS.filter(canPress)).toEqual([]);
});

it("says what you have down in all", async () => {
  const { place } = await localBar();

  await place("red", "17-20");

  expect(says("Your bet 20")).toBe(true);
});

it("says what the spot you're aiming at pays", async () => {
  const { aim } = await localBar();

  aim("17-20");

  expect(says("Pays 17 to 1")).toBe(true);
});

it("says what you have on the spot you're aiming at", async () => {
  const { place, aim } = await localBar();
  await place("17-20", "17-20");

  aim("17-20");

  expect(says("20 pays 17 to 1")).toBe(true);
});

it("says why a chip can't go on the spot you're aiming at", async () => {
  const { aim } = await localBar();
  fireEvent.click(screen.getByRole("radio", { name: "5,000 credits" }));

  aim("17");

  expect(says("Not enough credits for that.")).toBe(true);
});

it("puts down the chip you picked", async () => {
  const { place } = await localBar();
  fireEvent.click(screen.getByRole("radio", { name: "100 credits" }));

  await place("red");

  expect(says("Your bet 100")).toBe(true);
});

it("starts with 10 picked", async () => {
  await localBar();

  expect(
    screen.getByRole<HTMLInputElement>("radio", { name: "10 credits" }).checked,
  ).toBe(true);
});

type Presses = Pick<Awaited<ReturnType<typeof localBar>>, "press" | "type">;

const WAYS = [
  ["its button", (bar, name) => bar.press(name)],
  ["its letter", (bar, name) => bar.type(LETTERS[name])],
] as const satisfies ReadonlyArray<
  readonly [string, (bar: Presses, name: Key) => Promise<void>]
>;

it.each(WAYS)("takes back the last chip by %s", async (_, use) => {
  const bar = await localBar();
  await bar.place("red", "17");

  await use(bar, "Undo");

  expect(says("Your bet 10")).toBe(true);
});

it.each(WAYS)("takes every chip back by %s", async (_, use) => {
  const bar = await localBar();
  await bar.place("red", "17");

  await use(bar, "Clear");

  expect([says("Your bet 20"), canPress("Clear")]).toEqual([false, false]);
});

it.each(WAYS)("says you're done betting by %s", async (_, use) => {
  const bar = await localBar();
  await bar.place("red");

  await use(bar, "Spin");

  expect(bar.send).toHaveBeenLastCalledWith(1, { type: "ready" });
});

it.each(WAYS)("bets the last layout again by %s", async (_, use) => {
  const bar = await localBar();
  await bar.place("red", "17-20");
  await bar.press("Spin");
  await bar.wait(BALL_LANDS_MS);
  await bar.wait(WATCH_LANDED_MS);

  await use(bar, "Repeat");

  expect(says("Your bet 20")).toBe(true);
});

it.each(["Undo", "Clear", "Repeat", "Spin"] as const)(
  "keeps the focus on %s as its press turns it off",
  async (name) => {
    const { place, press, wait } = await localBar();
    await place("red");
    if (name === "Repeat") {
      await press("Spin");
      await wait(BALL_LANDS_MS);
      await wait(WATCH_LANDED_MS);
    }
    key(name).focus();

    await press(name);

    expect([document.activeElement, canPress(name)]).toEqual([
      key(name),
      false,
    ]);
  },
);

it.each([
  ["Undo", "U"],
  ["Clear", "C"],
] as const)(
  "has %s as an icon that names itself and its letter",
  async (name, letter) => {
    await localBar();

    const icon = key(name);

    expect([icon.textContent, icon.getAttribute("aria-keyshortcuts")]).toEqual([
      "",
      letter,
    ]);
  },
);

it("switches to the wheel by its letter", async () => {
  const { type, store } = await localBar();

  await type("v");

  expect(store.get(isWheelInViewAtom)).toBe(true);
});

it("mutes the sound on Q", async () => {
  stubLocalStorage();
  const { type, store } = await localBar();

  await type("q");

  expect(store.get(isSoundMutedAtom)).toBe(true);
});

it("gives each key one action", () => {
  const keys = SHORTCUTS.map(({ key: name }) => name);

  expect(new Set(keys).size).toBe(keys.length);
});

it("leaves a letter with Ctrl to the browser", async () => {
  const { place, type } = await localBar();
  await place("red");

  await type("c", { ctrlKey: true });

  expect(says("Your bet 10")).toBe(true);
});

it("shows the shortcuts on a question mark", async () => {
  const { type, store } = await localBar();

  await type("?");

  expect(store.get(rulesDialogAtom)).toBe("shortcuts");
});

it("says there are no more bets, and no number, until the ball lands", async () => {
  const { place, press, wait } = await localBar();
  await place("red");
  await press("Spin");

  await wait(BALL_LANDS_MS - 1);

  expect([says("No more bets"), says("17 black")]).toEqual([true, false]);
});

it("has every key off while the ball rolls", async () => {
  const { place, press, wait } = await localBar();
  await place("red");
  await press("Spin");

  await wait(BALL_LANDS_MS - 1);

  expect(KEYS.filter(canPress)).toEqual([]);
});

it.each([
  ["17", "17 black", "-10"],
  ["32", "32 red", "+10"],
] as const)(
  "says where the ball landed and what it came to on %s",
  async (pocket, number, net) => {
    const { place, press, wait } = await localBar(pocket);
    await place("red");
    await press("Spin");

    await wait(BALL_LANDS_MS);

    expect([says(number), says(net)]).toEqual([true, true]);
  },
);

it("says how the spin ended before what the spot under your pointer pays", async () => {
  const { place, press, aim, wait } = await localBar();
  await place("red");
  await press("Spin");
  aim("red");

  await wait(BALL_LANDS_MS);

  expect(says("-10")).toBe(true);
});

it("says why the table refused your layout", async () => {
  const { place, refuse } = shownBar(sharedRoulette());
  await place("red");

  await act(() => refuse("insufficientBalance"));

  expect(statuses()).toContain("Not enough credits for that.");
});

it("says when your last chips came too late", async () => {
  const { place, otherBets, answer, lock } = shownBar(sharedRoulette());
  await act(otherBets);
  await place("red");
  await act(answer);
  await place("17");

  await act(lock);

  expect(statuses()).toContain("Too late for your last chips");
});

it("says others are betting once you're ready", async () => {
  const { place, press, answer, otherBets } = shownBar(sharedRoulette());
  await act(otherBets);
  await place("red");
  await act(answer);
  await press("Spin");

  await act(answer);

  expect(says("Others betting")).toBe(true);
});

it("opens your bets from the plate while others are betting", async () => {
  const { store, place, press, answer, otherBets } = shownBar(sharedRoulette());
  await act(otherBets);
  await place("red");
  await act(answer);
  await press("Spin");
  await act(answer);

  fireEvent.click(screen.getByRole("button", { name: "Others betting" }));

  expect(store.get(betsDialogAtom)).toBe(true);
});

const EIGHT_SEATS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const ACCOUNT = {
  id: "guest-1",
  email: null,
  name: "Guest 4821",
  canPickName: false,
};

async function watchedBar(taken: Parameters<typeof watchedRoulette>[0] = [1]) {
  const bar = shownBar(watchedRoulette(taken));
  await bar.wait(0);
  return bar;
}

it.each(WAYS)("sits you down by %s", async (_, use) => {
  const bar = await watchedBar();

  await use(bar, "Join");

  expect(bar.asked()).toEqual([2]);
});

it("has the chips and Spin once you have a seat", async () => {
  const { press, hear, table } = await watchedBar();
  await press("Join");

  await act(() => hear(table.seatYou(2)));

  expect([
    screen.queryByRole("button", { name: "Join" }),
    screen.queryByRole("button", { name: "Spin" }) !== null,
  ]).toEqual([null, true]);
});

it("doesn't say how to sit while a seat's open", async () => {
  await watchedBar();

  expect(screen.getByRole("region", { name: "Your seat" }).textContent).toBe(
    "JoinJ",
  );
});

it("has only Join, off, with every seat taken", async () => {
  await watchedBar(EIGHT_SEATS);

  expect([
    screen.getByRole("region", { name: "Your seat" }).textContent,
    canPress("Join"),
  ]).toEqual(["JoinJ", false]);
});

const buttonLabels = () =>
  screen
    .getAllByRole("button")
    .map(
      ({ childNodes }) =>
        [...childNodes].find(({ nodeType }) => nodeType === Node.TEXT_NODE)
          ?.textContent,
    );

it.each([
  ["with a seat open", {}, ["Lobby", "Join"]],
  [
    "with your credits at another table",
    { tableId: "main" },
    ["Lobby", "Go there"],
  ],
  [
    "while a guest is broke",
    { balanceCents: 0, debtCents: 100_000 },
    ["Lobby", "Bankruptcy", "Take marker", "Create account"],
  ],
])("has only these keys on a phone %s", async (_, wallet, labels) => {
  const { store, report } = await watchedBar();
  await act(() => report(wallet));

  act(() => {
    store.set(accountAtom, ACCOUNT);
    store.set(phoneViewportAtom, true);
  });

  expect(buttonLabels()).toEqual(labels);
});

it("says a spin that nets nothing did", async () => {
  const { place, press, wait } = await localBar("17");
  await place("red", "black");
  await press("Spin");

  await wait(BALL_LANDS_MS);

  expect([says("17 black"), says("Net 0")]).toEqual([true, true]);
});

it("keeps the focus in the bar as Join goes away", async () => {
  const { press, hear, table } = await watchedBar();
  key("Join").focus();
  await press("Join");

  await act(() => hear(table.seatYou(2)));

  expect(document.activeElement).toBe(
    screen.getByRole("region", { name: "Your seat" }),
  );
});

it.each(WAYS)("leaves your seat by %s", async (_, use) => {
  const bar = await localBar();

  await use(bar, "Leave");

  expect([bar.send.mock.lastCall, canPress("Join")]).toEqual([
    [1, { type: "leave" }],
    true,
  ]);
});

it("offers a marker once you're broke at your seat", async () => {
  const { place, press, wait } = await localBar("17");
  fireEvent.click(screen.getByRole("radio", { name: "1,000 credits" }));
  await place("red");
  await press("Spin");
  await wait(BALL_LANDS_MS - 1);
  const rolling = screen.queryByRole("button", { name: "Take marker" });

  await wait(1);

  expect([
    rolling,
    screen.queryByRole("button", { name: "Take marker" }) !== null,
  ]).toEqual([null, true]);
});

it.each([
  [
    "its button",
    () => fireEvent.click(screen.getByRole("button", { name: "Take marker" })),
  ],
  ["its letter", () => fireEvent.keyDown(window, { key: "m" })],
])("takes a marker by %s", async (_, use) => {
  const { report, connection } = await watchedBar();
  await act(() => report({ balanceCents: 0 }));

  use();

  expect(connection.takeMarker).toHaveBeenCalledOnce();
});

it("asks before a bankruptcy", async () => {
  const { report } = await watchedBar();
  await act(() => report({ balanceCents: 0, debtCents: 100_000 }));

  fireEvent.click(screen.getByRole("button", { name: "Bankruptcy" }));

  expect(
    screen.queryByRole("dialog", { name: "Declare bankruptcy?" }),
  ).not.toBeNull();
});

it("says which table has your credits", async () => {
  const { report } = await watchedBar();

  await act(() => report({ balanceCents: 0, tableId: "main" }));

  expect(says("Your credits are at the old blackjack table.")).toBe(true);
});

it("says why you lost your seat", async () => {
  const { store } = await watchedBar();

  act(() => store.set(lostSeatAtom, true));

  expect(statuses()).toContain("You lost your seat for not betting.");
});

it.each([
  ["in place of why you can't sit from bar up", false],
  ["with why you can't sit on a phone", true],
])("says why you lost your seat %s", async (_, isPhone) => {
  const { store } = await watchedBar();

  act(() => {
    store.set(isWalletHeldAtom, true);
    store.set(phoneViewportAtom, isPhone);
    store.set(lostSeatAtom, true);
  });

  expect([
    statuses().includes("You lost your seat for not betting."),
    says("Getting your credits…"),
  ]).toEqual([true, isPhone]);
});

it("keeps the lost seat's live region as your credits run out", async () => {
  const { store, report } = await watchedBar();
  act(() => store.set(lostSeatAtom, true));
  const region = screen.getByText("You lost your seat for not betting.");

  await act(() => report({ balanceCents: 0 }));

  expect([region.isConnected, region.textContent]).toEqual([true, ""]);
});

it("has only the marker's key to say you're out of chips", async () => {
  const { report } = await watchedBar();

  await act(() => report({ balanceCents: 0 }));

  expect(screen.getByRole("region", { name: "Your seat" }).textContent).toBe(
    "Take markerM",
  );
});

it("says why the connection stopped in place of the keys", async () => {
  const { status } = await watchedBar();

  act(() => status("openedElsewhere"));

  expect([
    says("You’re playing in another tab"),
    screen.queryByRole("button", { name: "Join" }),
  ]).toEqual([true, null]);
});

it("offers only another try when the table has all its viewers", async () => {
  const { status, store } = await watchedBar();
  store.set(accountAtom, ACCOUNT);

  act(() => status("tableFull"));

  expect(buttonLabels()).toEqual(["Lobby", "Try again"]);
});

it("offers the lobby once when there's no such table", async () => {
  const { status, store } = await watchedBar();
  store.set(accountAtom, ACCOUNT);

  act(() => status("tableMissing"));

  expect(buttonLabels()).toEqual(["Lobby"]);
});
