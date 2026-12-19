import { describe, expect, it } from "vitest";

import { createTableRules } from "@game/blackjack/rules";
import { createTable } from "@game/blackjack/state";
import type { RoundSummary } from "@game/blackjack/state";
import { viewFor } from "@game/blackjack/view";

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
};

describe("yourRows", () => {
  it("labels a natural that pushed in the last round as a natural", () => {
    const view = {
      ...viewFor(createTable(createTableRules()), SEAT),
      lastRound: PUSHED_NATURAL,
    };

    const [row] = yourRows(view, SEAT);

    expect(row?.isNatural).toBe(true);
  });
});
