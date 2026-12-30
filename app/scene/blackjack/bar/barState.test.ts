import { describe, expect, it } from "vitest";

import { publicView, SEAT_NUMBERS, viewFor } from "@aceface/engine/blackjack";
import type {
  Hand,
  PublicView,
  SeatNumber,
  TableIntent,
} from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import {
  barState,
  isYourMove,
  titlePlace,
} from "@/scene/blackjack/bar/barState";
import type { BarInput, BarState } from "@/scene/blackjack/bar/barState";
import { chipWindow } from "@/scene/blackjack/bar/chipWindow";

const SEAT = 3;
const OTHER_SEAT = 5;
const BET_CENTS = 1000;
const BALANCE_CENTS = 100_000;
const SIXTEEN_V_SEVEN: Hand = ["ST", "D7", "H6", "C8"];
const NINETEEN_V_ACE: Hand = ["HT", "DA", "S9", "C8"];
const BLACKJACK_V_ACE: Hand = ["HA", "DA", "SK", "C8"];

/** The table once these seats have joined and these intents are in. */
function viewAfter(
  seats: ReadonlyArray<SeatNumber>,
  intents: ReadonlyArray<TableIntent> = [],
  shoeTop: Hand = [],
): PublicView {
  let state = seatedTable(seats, { shoeTop });
  for (const intent of intents) {
    state = applied(state, intent).state;
  }
  return publicView(viewFor(state, []));
}

function bet(seat: SeatNumber): TableIntent {
  return { type: "bet", seat, amountCents: BET_CENTS };
}

const OPEN_TABLE = viewAfter([]);
const FULL_TABLE = viewAfter(SEAT_NUMBERS);
const YOU_SEATED = viewAfter([SEAT]);
const YOUR_BET_IN = viewAfter([SEAT, OTHER_SEAT], [bet(SEAT)]);
const YOUR_TURN = viewAfter([SEAT], [bet(SEAT)], SIXTEEN_V_SEVEN);
const CHIP_ROW = chipWindow(YOU_SEATED.rules, BALANCE_CENTS, null, true);

const UNSEATED: BarInput = {
  view: OPEN_TABLE,
  seat: null,
  stopped: null,
  offered: [],
  chipRow: null,
  isBroke: false,
  bankruptcy: "none",
  moneyElsewhere: null,
  hasAccount: true,
  hasWallet: true,
  hasLeftHand: false,
};
const SEATED: BarInput = {
  ...UNSEATED,
  view: YOU_SEATED,
  seat: SEAT,
  chipRow: CHIP_ROW,
};

describe("barState", () => {
  it("is nothing before the table's first view", () => {
    expect(barState({ ...UNSEATED, view: null })).toBeNull();
  });

  it("is stopped before the first view too", () => {
    expect(
      barState({ ...UNSEATED, view: null, stopped: "tableMissing" }),
    ).toEqual({
      kind: "stopped",
      stopped: "tableMissing",
      offersTables: false,
    });
  });

  it("offers other tables when this one has all its viewers", () => {
    expect(barState({ ...UNSEATED, stopped: "tableFull" })).toEqual({
      kind: "stopped",
      stopped: "tableFull",
      offersTables: true,
    });
  });

  it("offers no other tables without an account", () => {
    expect(
      barState({ ...UNSEATED, stopped: "tableFull", hasAccount: false }),
    ).toEqual({ kind: "stopped", stopped: "tableFull", offersTables: false });
  });

  it("is broke, with what bankruptcy is to you", () => {
    expect(
      barState({ ...UNSEATED, isBroke: true, bankruptcy: "open" }),
    ).toEqual({ kind: "broke", bankruptcy: "open", isSeated: false });
  });

  it("says which table has your money", () => {
    expect(barState({ ...UNSEATED, moneyElsewhere: "ABC234" })).toEqual({
      kind: "moneyElsewhere",
      tableId: "ABC234",
    });
  });

  it("is out of seats when every one is taken", () => {
    expect(barState({ ...UNSEATED, view: FULL_TABLE })).toEqual({
      kind: "seatsTaken",
    });
  });

  it("only has no seat for you at a full table without an account", () => {
    expect(
      barState({ ...UNSEATED, view: FULL_TABLE, hasAccount: false }),
    ).toEqual({ kind: "noSeat", hasEmptySeat: false, isLastHandOut: false });
  });

  it("has no seat while there's one to take", () => {
    expect(barState(UNSEATED)).toEqual({
      kind: "noSeat",
      hasEmptySeat: true,
      isLastHandOut: false,
    });
  });

  it("takes a hand left at the table for yours until there's a wallet", () => {
    const view = viewAfter(
      [SEAT, OTHER_SEAT],
      [bet(SEAT), bet(OTHER_SEAT), { type: "leave", seat: SEAT }],
      SIXTEEN_V_SEVEN,
    );

    expect(barState({ ...UNSEATED, view, hasWallet: false })).toEqual({
      kind: "noSeat",
      hasEmptySeat: true,
      isLastHandOut: true,
    });
  });

  it("is building a bet while betting is open", () => {
    expect(barState(SEATED)).toEqual({
      kind: "buildingBet",
      view: YOU_SEATED,
      seat: SEAT,
      chipRow: CHIP_ROW,
      isSittingOut: false,
    });
  });

  it("can build a bet while sitting out", () => {
    const view = viewAfter(
      [SEAT, OTHER_SEAT, 6],
      [bet(OTHER_SEAT), { type: "sitOut", seat: SEAT }],
    );

    expect(barState({ ...SEATED, view })).toMatchObject({
      kind: "buildingBet",
      isSittingOut: true,
    });
  });

  it("has your bet once it's placed", () => {
    expect(barState({ ...SEATED, view: YOUR_BET_IN })).toEqual({
      kind: "betPlaced",
      view: YOUR_BET_IN,
      seat: SEAT,
      betCents: BET_CENTS,
    });
  });

  it("offers insurance with its price", () => {
    const view = viewAfter([SEAT], [bet(SEAT)], NINETEEN_V_ACE);

    expect(barState({ ...SEATED, view, offered: ["insurance"] })).toEqual({
      kind: "offer",
      offer: "insurance",
      insuranceCents: BET_CENTS / 2,
    });
  });

  it("offers even money with no price", () => {
    const view = viewAfter([SEAT], [bet(SEAT)], BLACKJACK_V_ACE);

    expect(barState({ ...SEATED, view, offered: ["evenMoney"] })).toEqual({
      kind: "offer",
      offer: "evenMoney",
      insuranceCents: null,
    });
  });

  it("is playing on your turn", () => {
    expect(
      barState({
        ...SEATED,
        view: YOUR_TURN,
        offered: ["hit", "stand", "surrender"],
      }),
    ).toEqual({
      kind: "playing",
      view: YOUR_TURN,
      seat: SEAT,
      isYourTurn: true,
      canSurrender: true,
    });
  });

  it("is playing while you wait", () => {
    expect(barState({ ...SEATED, view: YOUR_TURN })).toMatchObject({
      kind: "playing",
      isYourTurn: false,
      canSurrender: false,
    });
  });
});

describe("barState when two hold", () => {
  it("puts a stop over being broke", () => {
    expect(
      barState({ ...UNSEATED, stopped: "openedElsewhere", isBroke: true })
        ?.kind,
    ).toBe("stopped");
  });

  it("puts being broke over money at another table", () => {
    expect(
      barState({ ...UNSEATED, isBroke: true, moneyElsewhere: "ABC234" })?.kind,
    ).toBe("broke");
  });

  it("puts a last hand out over every seat being taken", () => {
    expect(
      barState({ ...UNSEATED, view: FULL_TABLE, hasLeftHand: true }),
    ).toEqual({ kind: "noSeat", hasEmptySeat: false, isLastHandOut: true });
  });
});

const BUILDING_BET: BarState = {
  kind: "buildingBet",
  view: YOU_SEATED,
  seat: SEAT,
  chipRow: CHIP_ROW,
  isSittingOut: false,
};
const BET_PLACED: BarState = {
  kind: "betPlaced",
  view: YOUR_BET_IN,
  seat: SEAT,
  betCents: BET_CENTS,
};
const OFFER: BarState = {
  kind: "offer",
  offer: "evenMoney",
  insuranceCents: null,
};
const PLAYING: BarState = {
  kind: "playing",
  view: YOUR_TURN,
  seat: SEAT,
  isYourTurn: true,
  canSurrender: false,
};
const NOTICES: ReadonlyArray<BarState> = [
  { kind: "stopped", stopped: "openedElsewhere", offersTables: false },
  { kind: "broke", bankruptcy: "none", isSeated: false },
  { kind: "moneyElsewhere", tableId: "ABC234" },
  { kind: "seatsTaken" },
  { kind: "noSeat", hasEmptySeat: true, isLastHandOut: false },
];

describe("titlePlace", () => {
  it.each(NOTICES)("is the notice for $kind", (state) => {
    expect(titlePlace(state)).toBe("notice");
  });

  it.each([
    ["while you build a bet", BUILDING_BET],
    ["on your turn", PLAYING],
  ])("is the keys %s", (_, state) => {
    expect(titlePlace(state)).toBe("keys");
  });

  it.each([
    ["while you sit out", { ...BUILDING_BET, isSittingOut: true }],
    ["once your bet is placed", BET_PLACED],
    ["for an offer", OFFER],
    ["while you wait", { ...PLAYING, isYourTurn: false }],
  ])("is a plate %s", (_, state) => {
    expect(titlePlace(state)).toBe("plate");
  });
});

describe("isYourMove", () => {
  it.each([
    ["while you can place a bet", BUILDING_BET],
    ["for an offer", OFFER],
    ["on your turn", PLAYING],
  ])("is true %s", (_, state) => {
    expect(isYourMove(state, true)).toBe(true);
  });

  it("is false until a bet can go in", () => {
    expect(isYourMove(BUILDING_BET, false)).toBe(false);
  });

  it.each([
    ["while you sit out", { ...BUILDING_BET, isSittingOut: true }],
    ["once your bet is placed", BET_PLACED],
    ["while you wait", { ...PLAYING, isYourTurn: false }],
  ])("is false %s", (_, state) => {
    expect(isYourMove(state, true)).toBe(false);
  });

  it.each(NOTICES)("is false for $kind", (state) => {
    expect(isYourMove(state, true)).toBe(false);
  });
});
