import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Hand, PlayerAction, SeatNumber } from "@aceface/engine/blackjack";

import { soundPlayer } from "@/audio/soundPlayer";
import type { SoundName } from "@/audio/sounds";
import { bindTableConnection } from "@/state/bindTableConnection";
import {
  displayedViewAtom,
  roundOpenAtom,
  sendIntentAtom,
  sitAtom,
  takeMarkerAtom,
} from "@/state/blackjackAtoms";
import {
  bet,
  fakeClock,
  LANDED_MS,
  sharedTable,
  STEP_MS,
  YOU,
} from "@/state/testing/sharedTable";

// Seat 3 alone gets 10-9 or a pair of twos against the dealer's 7 and 10.
const NINETEEN: Hand = ["ST", "D7", "S9", "CT"];
const LOW_HAND: Hand = ["S2", "D7", "H2", "CT", "S3", "H3"];
// A split wins with 20 and then loses with 15.
const SPLIT_WIN_THEN_LOSE: Hand = ["ST", "D7", "HT", "CT", "SK", "H5"];
const OTHER = 5;
// Under the table's minimum bet.
const BROKE_CENTS = 50;

type Table = ReturnType<typeof sharedTable>;

fakeClock();

const played: Array<SoundName> = [];
beforeEach(() => {
  played.length = 0;
  vi.spyOn(soundPlayer, "play").mockImplementation((name) => {
    played.push(name);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** The sounds since this was last asked. */
function heard(): ReadonlyArray<SoundName> {
  return played.splice(0);
}

/** Plays the scene a frame or so at a time, which a browser does, until everything has landed. */
function land({ wait }: Table): void {
  for (let ms = 0; ms < LANDED_MS; ms += STEP_MS) {
    wait(STEP_MS);
  }
}

function act(table: Table, action: PlayerAction): void {
  table.play({ ...action, seat: YOU });
  land(table);
}

/** Your turn, with what sounded on the way still to be heard. */
function dealt(shoeTop: Hand): Table {
  const table = sharedTable({ seats: [YOU], shoeTop });
  table.play(bet(YOU));
  land(table);
  return table;
}

/** Two seats, where the other one acts first or last by its number. */
function dealtWith(other: SeatNumber): Table {
  const table = sharedTable({ seats: [YOU, other] });
  table.play(bet(YOU), bet(other));
  land(table);
  return table;
}

it("plays nothing as the update with your result arrives", () => {
  const table = dealt(NINETEEN);
  heard();

  table.play({ type: "stand", seat: YOU });

  expect(heard()).toEqual([]);
});

it("plays your result once it lands", () => {
  const table = dealt(NINETEEN);
  heard();

  act(table, { type: "stand" });

  expect(heard()).toEqual(["result-win"]);
});

it("plays both results of a split that wins and loses, once each", () => {
  const table = dealt(SPLIT_WIN_THEN_LOSE);
  act(table, { type: "split" });
  act(table, { type: "stand" });
  heard();

  act(table, { type: "stand" });

  expect(heard().toSorted()).toEqual(["result-lose", "result-win"]);
});

it("plays your turn once the deal lands", () => {
  dealt(NINETEEN);

  expect(heard()).toEqual(["your-turn"]);
});

it("plays your turn once in a round with two hits", () => {
  const table = dealt(LOW_HAND);

  act(table, { type: "hit" });
  act(table, { type: "hit" });

  expect(heard()).toEqual(["your-turn"]);
});

it("plays your turn once in a round with a split", () => {
  const table = dealt(LOW_HAND);

  act(table, { type: "split" });
  act(table, { type: "stand" });

  expect(heard()).toEqual(["your-turn"]);
});

/** Your bet is in and everything has landed at once, before the table takes an action on it. */
function dealtAtOnce(): Table {
  const table = sharedTable({ seats: [YOU], shoeTop: NINETEEN });
  table.landAtOnce();
  table.play(bet(YOU));
  if (
    table.store.get(displayedViewAtom)?.phase !== "playing" ||
    table.store.get(roundOpenAtom)
  ) {
    throw new Error("Your turn didn't land before the round opened");
  }
  return table;
}

it("plays no turn before the round opens", () => {
  dealtAtOnce();

  expect(heard()).toEqual([]);
});

it("plays your turn as the round opens", () => {
  const table = dealtAtOnce();

  land(table);

  expect(heard()).toEqual(["your-turn"]);
});

it("plays no turn that's over before the round opens", () => {
  const table = dealtAtOnce();
  table.play({ type: "stand", seat: YOU });

  land(table);

  expect(heard()).toEqual(["result-win"]);
});

it("plays no turn for a hand you left while it was dealt", () => {
  const table = sharedTable({ seats: [YOU, OTHER] });
  table.play(bet(YOU), bet(OTHER), { type: "leave", seat: YOU });

  land(table);

  expect(heard()).toEqual([]);
});

it("plays nothing while you only watch", () => {
  const table = sharedTable({ seats: [YOU], you: null, shoeTop: NINETEEN });
  table.play(bet(YOU));
  land(table);

  act(table, { type: "stand" });

  expect(heard()).toEqual([]);
});

it("plays no turn for another seat's", () => {
  const table = dealtWith(OTHER);
  heard();

  act(table, { type: "stand" });

  expect(heard()).toEqual([]);
});

it("plays the result of a hand you left", () => {
  const table = dealtWith(OTHER);
  table.play({ type: "leave", seat: YOU });
  land(table);
  heard();

  table.play({ type: "stand", seat: OTHER });
  land(table);

  expect(heard()).toEqual(["result-win"]);
});

it("plays nothing for a snapshot in your turn", () => {
  const table = dealt(NINETEEN);
  heard();

  table.snapshot();
  land(table);

  expect(heard()).toEqual([]);
});

it("drops a turn that's waiting when a snapshot comes", () => {
  const table = dealtAtOnce();

  table.snapshot();
  land(table);

  expect(heard()).toEqual([]);
});

it("plays nothing for a round that ended while your link was down", () => {
  const table = dealt(NINETEEN);
  heard();
  table.playUnheard({ type: "stand", seat: YOU });

  table.snapshot();
  land(table);

  expect(heard()).toEqual([]);
});

it("drops a turn that's waiting when you leave the table", () => {
  const table = dealtAtOnce();

  table.unbind();

  expect(heard()).toEqual([]);
});

it("clicks once as you sit", () => {
  const { store } = sharedTable({ seats: [OTHER], you: null });

  store.set(sitAtom, YOU);

  expect(heard()).toEqual(["ui-click"]);
});

/** Your seat at a table opened after another was left, on the same store. */
function secondTable(balanceCents?: number): Table {
  const table = sharedTable({ seats: [YOU], balanceCents });
  table.unbind();
  bindTableConnection(table.store, table.connection, table.timeline);
  table.snapshot();
  return table;
}

it("clicks once for an action at a second table", () => {
  const { store } = secondTable();

  store.set(sendIntentAtom, { type: "sitOut" });

  expect(heard()).toEqual(["ui-click"]);
});

it("clicks once for a marker at a second table", () => {
  const { store } = secondTable(BROKE_CENTS);

  store.set(takeMarkerAtom);

  expect(heard()).toEqual(["ui-click"]);
});
