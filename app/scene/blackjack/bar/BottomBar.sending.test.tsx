// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { Provider } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Hand, PlayerAction } from "@aceface/engine/blackjack";

import { stubLocalStorage } from "@/lib/testing/fakeStorage";
import { BottomBar } from "@/scene/blackjack/bar/BottomBar";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";
import { isSoundMutedAtom } from "@/state/soundSettings";
import {
  bet,
  fakeClock,
  LANDED_MS,
  sharedTable,
  YOU,
} from "@/state/testing/sharedTable";
import { undrawnTable } from "@/state/testing/undrawnTable";

// Every action is legal on a first pair of eights against a 7.
const EIGHTS_V_SEVEN: Hand = ["S8", "D7", "H8", "CT"];
const SIXTEEN_V_SEVEN: Hand = ["ST", "D7", "H6", "CT"];
const NINETEEN_V_ACE: Hand = ["HT", "DA", "S9", "C8"];
const BLACKJACK_V_ACE: Hand = ["HA", "DA", "SK", "C8"];
// Under the table's minimum bet.
const BROKE_CENTS = 50;

type Table = ReturnType<typeof sharedTable>;

fakeClock();
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function shown(table: Table): Table {
  render(
    <Provider store={table.store}>
      <BottomBar />
    </Provider>,
  );
  return table;
}

/** Your bet is in and the deal has landed, so the table waits for you. */
function dealt(shoeTop: Hand): Table {
  const table = sharedTable({ seats: [YOU], shoeTop });
  table.play(bet(YOU));
  table.wait(LANDED_MS);
  return shown(table);
}

function broke(): Table {
  return shown(sharedTable({ seats: [YOU], balanceCents: BROKE_CENTS }));
}

function click(name: string): void {
  fireEvent.click(screen.getByRole("button", { name }));
}

function press(key: string, init: KeyboardEventInit = {}): void {
  fireEvent.keyDown(document.activeElement ?? document.body, { key, ...init });
}

/** What the connection was given to send, with the seat it was for. */
function sent({ connection }: Table) {
  return vi.mocked(connection.send).mock.calls;
}

const ACTIONS = [
  ["Hit", "h", EIGHTS_V_SEVEN, { type: "hit" }],
  ["Stand", "s", EIGHTS_V_SEVEN, { type: "stand" }],
  ["Double", "d", EIGHTS_V_SEVEN, { type: "double" }],
  ["Split", "p", EIGHTS_V_SEVEN, { type: "split" }],
  ["Take 5", "i", NINETEEN_V_ACE, { type: "insurance", take: true }],
  ["Decline", "n", NINETEEN_V_ACE, { type: "insurance", take: false }],
  ["Take", "i", BLACKJACK_V_ACE, { type: "evenMoney", take: true }],
  ["Decline", "n", BLACKJACK_V_ACE, { type: "evenMoney", take: false }],
] as const satisfies ReadonlyArray<
  readonly [string, string, Hand, PlayerAction]
>;

describe("the bar's buttons", () => {
  it.each(ACTIONS)("%s (%s) on %j sends %j", (name, _key, shoeTop, action) => {
    const table = dealt(shoeTop);

    click(name);

    expect(sent(table)).toEqual([[YOU, action]]);
  });

  it("send nothing for an action the hand can't take", () => {
    const table = dealt(SIXTEEN_V_SEVEN);

    click("Split");

    expect(sent(table)).toEqual([]);
  });

  it("send one action until the table answers", () => {
    const table = dealt(EIGHTS_V_SEVEN);

    click("Hit");
    click("Stand");

    expect(sent(table)).toEqual([[YOU, { type: "hit" }]]);
  });

  it("send nothing while the link is down", () => {
    const table = dealt(NINETEEN_V_ACE);
    act(() => table.status("reconnecting"));

    click("Decline");

    expect(sent(table)).toEqual([]);
  });

  it("place the bet the chips make", () => {
    const table = shown(sharedTable({ seats: [YOU] }));

    click("Add 25");
    click("Add 50");
    click("Bet 75");

    expect(sent(table)).toEqual([[YOU, { type: "bet", amountCents: 7500 }]]);
  });

  it("place no bet with no chips in it", () => {
    const table = shown(sharedTable({ seats: [YOU] }));

    click("Bet");

    expect(sent(table)).toEqual([]);
  });

  it("ask for a marker while you're broke", () => {
    const { connection } = broke();

    click("Take marker");

    expect(connection.takeMarker).toHaveBeenCalledOnce();
  });

  it("ask for no marker while the link is down", () => {
    const { connection, status } = broke();
    act(() => status("reconnecting"));

    click("Take marker");

    expect(connection.takeMarker).not.toHaveBeenCalled();
  });
});

describe("the table's keys", () => {
  it.each(ACTIONS)("%s (%s) on %j sends %j", (_name, key, shoeTop, action) => {
    const table = dealt(shoeTop);

    press(key);

    expect(sent(table)).toEqual([[YOU, action]]);
  });

  it("send nothing for an action the hand can't take", () => {
    const table = dealt(SIXTEEN_V_SEVEN);

    press("p");

    expect(sent(table)).toEqual([]);
  });

  it("place the bet the chips make on B", () => {
    const table = shown(sharedTable({ seats: [YOU] }));
    click("Add 25");

    press("b");

    expect(sent(table)).toEqual([[YOU, { type: "bet", amountCents: 2500 }]]);
  });

  it("ask for a marker on M", () => {
    const { connection } = broke();

    press("m");

    expect(connection.takeMarker).toHaveBeenCalledOnce();
  });

  it("show the shortcuts on a question mark", () => {
    const { store } = dealt(EIGHTS_V_SEVEN);

    press("?");

    expect(store.get(rulesDialogAtom)).toBe("shortcuts");
  });

  it("mute the sound on Q", () => {
    stubLocalStorage();
    const { store } = dealt(EIGHTS_V_SEVEN);

    press("q");

    expect(store.get(isSoundMutedAtom)).toBe(true);
  });

  it.each([
    ["held down", { repeat: true }],
    ["with Ctrl", { ctrlKey: true }],
    ["with Alt", { altKey: true }],
    ["with Meta", { metaKey: true }],
  ])("do nothing %s", (_how, init) => {
    const table = dealt(EIGHTS_V_SEVEN);

    press("h", init);

    expect(sent(table)).toEqual([]);
  });

  it("do nothing while you type in a field", () => {
    const table = dealt(EIGHTS_V_SEVEN);
    render(<input aria-label="A field" />);
    screen.getByRole("textbox", { name: "A field" }).focus();

    press("h");

    expect(sent(table)).toEqual([]);
  });

  it("do nothing under an open dialog", () => {
    const table = dealt(EIGHTS_V_SEVEN);
    render(<div role="dialog" />);

    press("h");

    expect(sent(table)).toEqual([]);
  });
});

describe("a table that isn't drawn in full yet", () => {
  const TABLE = "K7M2QX-blackjack-1";

  it("gets no bet from the bar or its key", () => {
    const table = sharedTable({ seats: [YOU] });
    undrawnTable(table.store, TABLE);
    shown(table);

    click("Add 25");
    click("Bet 25");
    press("b");

    expect(sent(table)).toEqual([]);
  });

  it("gets no action from the bar or its key", () => {
    const table = dealt(EIGHTS_V_SEVEN);
    act(() => {
      undrawnTable(table.store, TABLE);
    });

    click("Hit");
    press("h");

    expect(sent(table)).toEqual([]);
  });

  it("gets the bet you built once it is", () => {
    const table = sharedTable({ seats: [YOU] });
    const draw = undrawnTable(table.store, TABLE);
    shown(table);
    click("Add 25");

    act(draw);
    click("Bet 25");

    expect(sent(table)).toEqual([[YOU, { type: "bet", amountCents: 2500 }]]);
  });
});
