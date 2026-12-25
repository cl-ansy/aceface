import { describe, expect, it } from "vitest";

import {
  createTableRules,
  createTable,
  HIDDEN_CARD,
  viewFor,
} from "@aceface/engine/blackjack";
import type {
  RoundSummary,
  HandView,
  RoundView,
} from "@aceface/engine/blackjack";

import { handRows } from "@/scene/blackjack/badges/handRows";

const SEAT = 3;

// Seat 3's A-K pushed against the dealer's K-A.
const PUSHED_NATURAL: RoundSummary = {
  dealer: ["SK", "DA"],
  hands: [
    {
      seat: SEAT,
      hand: 0,
      cards: ["HA", "DK"],
      betCents: 1000,
      doubled: false,
      natural: true,
      result: "push",
      netCents: 0,
    },
  ],
  insurance: [],
  departedSeats: [],
};

// Seat 3's player left mid-round with 5-6 on a 10 credit bet.
const DEPARTED_HAND: HandView = {
  id: 0,
  seat: SEAT,
  cards: ["H5", "D6"],
  betCents: 1000,
  fromSplit: false,
  doubled: false,
  status: "waiting",
  settlement: null,
};

// Seat 3's 9-8 drew a king.
const BUSTED_HAND: HandView = {
  ...DEPARTED_HAND,
  cards: ["H9", "S8", "DK"],
  status: "busted",
};

const DEPARTED_ROUND: RoundView = {
  dealer: ["S9", HIDDEN_CARD],
  holeCardRevealed: false,
  hands: [DEPARTED_HAND],
  insurance: [],
  departedSeats: [SEAT],
  opensAt: null,
};

const DEPARTED_LAST_ROUND: RoundSummary = {
  dealer: ["S9", "C7"],
  hands: [
    {
      seat: SEAT,
      hand: 0,
      cards: ["H5", "D6"],
      betCents: 1000,
      doubled: false,
      natural: false,
      result: "lose",
      netCents: -1000,
    },
  ],
  insurance: [],
  departedSeats: [SEAT],
};

const emptyTableView = () => viewFor(createTable(createTableRules()), [SEAT]);

// Seat 5's 9-8 still in play beside seat 3's.
const TWO_SEAT_ROUND: RoundView = {
  ...DEPARTED_ROUND,
  hands: [
    DEPARTED_HAND,
    { ...DEPARTED_HAND, id: 1, seat: 5, cards: ["H9", "S8"] },
  ],
  departedSeats: [],
};

describe("handRows", () => {
  it("labels a natural that pushed in the last round as a natural", () => {
    const view = {
      ...emptyTableView(),
      lastRound: PUSHED_NATURAL,
    };

    const [row] = handRows(view);

    expect(row?.isNatural).toBe(true);
  });

  it("includes every seat's hands", () => {
    const view = { ...emptyTableView(), round: TWO_SEAT_ROUND };

    expect(handRows(view).map(({ seat }) => seat)).toEqual([SEAT, 5]);
  });

  it("marks a departed player's hands in this round", () => {
    const view = { ...emptyTableView(), round: DEPARTED_ROUND };

    expect(handRows(view).map(({ departed }) => departed)).toEqual([true]);
  });

  it("marks a departed player's hands in the last round", () => {
    const view = { ...emptyTableView(), lastRound: DEPARTED_LAST_ROUND };

    expect(handRows(view).map(({ departed }) => departed)).toEqual([true]);
  });

  it("keys a hand by its id in the round and its summary alike", () => {
    const view = { ...emptyTableView(), lastRound: DEPARTED_LAST_ROUND };

    expect(handRows(view).map(({ key }) => key)).toEqual([DEPARTED_HAND.id]);
  });

  it("gives a busted hand its result before the round settles", () => {
    const view = {
      ...emptyTableView(),
      round: { ...TWO_SEAT_ROUND, hands: [BUSTED_HAND] },
    };

    expect(handRows(view)[0]?.result).toBe("bust");
  });

  it("gives a surrendered hand its result before the round settles", () => {
    const view = {
      ...emptyTableView(),
      round: {
        ...TWO_SEAT_ROUND,
        hands: [{ ...DEPARTED_HAND, status: "surrendered" as const }],
      },
    };

    expect(handRows(view)[0]?.result).toBe("surrender");
  });

  it("leaves a hand still in play without a result", () => {
    const view = { ...emptyTableView(), round: TWO_SEAT_ROUND };

    expect(handRows(view)[0]?.result).toBeNull();
  });

  it("marks the hand being played", () => {
    const view = {
      ...emptyTableView(),
      round: {
        ...TWO_SEAT_ROUND,
        hands: [{ ...DEPARTED_HAND, status: "acting" as const }],
      },
    };

    expect(handRows(view)[0]?.isActing).toBe(true);
  });

  it("leaves a hand waiting its turn unmarked", () => {
    const view = { ...emptyTableView(), round: TWO_SEAT_ROUND };

    expect(handRows(view)[0]?.isActing).toBe(false);
  });

  it("marks both hands a seat split into", () => {
    const view = {
      ...emptyTableView(),
      round: {
        ...TWO_SEAT_ROUND,
        hands: [DEPARTED_HAND, { ...DEPARTED_HAND, id: 1 }],
      },
    };

    expect(handRows(view).map(({ isSplit }) => isSplit)).toEqual([true, true]);
  });

  it("leaves seats with a hand each unmarked as split", () => {
    const view = { ...emptyTableView(), round: TWO_SEAT_ROUND };

    expect(handRows(view).map(({ isSplit }) => isSplit)).toEqual([
      false,
      false,
    ]);
  });
});
