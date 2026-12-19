import { describe, expect, it } from "vitest";

import { createTableRules } from "@game/blackjack/rules";
import { createTable } from "@game/blackjack/state";
import type { RoundSummary } from "@game/blackjack/state";
import { HIDDEN_CARD, viewFor } from "@game/blackjack/view";
import type { HandView, RoundView } from "@game/blackjack/view";

import { yourRows } from "@/scene/blackjack/yourRows";

const SEAT = 3;

// Seat 3's A-K pushed against the dealer's K-A.
const PUSHED_NATURAL: RoundSummary = {
  dealer: ["SK", "DA"],
  hands: [
    {
      seat: SEAT,
      hand: 0,
      cards: ["HA", "DK"],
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

const DEPARTED_ROUND: RoundView = {
  dealer: ["S9", HIDDEN_CARD],
  holeCardRevealed: false,
  hands: [DEPARTED_HAND],
  insurance: [],
  departedSeats: [SEAT],
};

const DEPARTED_LAST_ROUND: RoundSummary = {
  dealer: ["S9", "C7"],
  hands: [
    {
      seat: SEAT,
      hand: 0,
      cards: ["H5", "D6"],
      natural: false,
      result: "lose",
      netCents: -1000,
    },
  ],
  insurance: [],
  departedSeats: [SEAT],
};

const emptyTableView = () => viewFor(createTable(createTableRules()), SEAT);

describe("yourRows", () => {
  it("labels a natural that pushed in the last round as a natural", () => {
    const view = {
      ...emptyTableView(),
      lastRound: PUSHED_NATURAL,
    };

    const [row] = yourRows(view, SEAT);

    expect(row?.isNatural).toBe(true);
  });

  it("leaves out a departed player's hands in this round", () => {
    const view = { ...emptyTableView(), round: DEPARTED_ROUND };

    expect(yourRows(view, SEAT)).toEqual([]);
  });

  it("leaves out a departed player's hands in the last round", () => {
    const view = { ...emptyTableView(), lastRound: DEPARTED_LAST_ROUND };

    expect(yourRows(view, SEAT)).toEqual([]);
  });
});
