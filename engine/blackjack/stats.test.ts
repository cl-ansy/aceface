import { describe, expect, it } from "vitest";

import type { SeatNumber } from "./rules.ts";
import type { RoundSummary } from "./state.ts";
import {
  addSeatRound,
  addTableRound,
  NO_SEAT_STATS,
  NO_TABLE_STATS,
} from "./stats.ts";
import type { SeatStats } from "./stats.ts";

type SummaryHand = RoundSummary["hands"][number];

const SEAT: SeatNumber = 3;
const OTHER_SEAT: SeatNumber = 5;
const BET_CENTS = 1000;

const WIN: SummaryHand = {
  seat: SEAT,
  hand: 0,
  cards: ["HT", "S9"],
  betCents: BET_CENTS,
  doubled: false,
  natural: false,
  result: "win",
  netCents: BET_CENTS,
};
const LOSS: SummaryHand = { ...WIN, result: "lose", netCents: -BET_CENTS };
const PUSH: SummaryHand = { ...WIN, result: "push", netCents: 0 };

function round(
  hands: ReadonlyArray<SummaryHand>,
  rest: Partial<RoundSummary> = {},
): RoundSummary {
  return {
    dealer: ["D9", "C8"],
    hands,
    insurance: [],
    departedSeats: [],
    ...rest,
  };
}

function seatStats(...rounds: ReadonlyArray<RoundSummary>): SeatStats {
  return rounds.reduce(
    (stats, summary) => addSeatRound(stats, summary, SEAT),
    NO_SEAT_STATS,
  );
}

describe("addSeatRound", () => {
  it("adds each round to the total before it", () => {
    expect(seatStats(round([WIN]), round([LOSS]), round([PUSH]))).toEqual({
      ...NO_SEAT_STATS,
      rounds: 3,
      hands: 3,
      won: 1,
      lost: 1,
      pushed: 1,
      wageredCents: BET_CENTS * 3,
      netCents: 0,
      biggestWinCents: BET_CENTS,
    });
  });

  it("counts a bust as a loss too", () => {
    const stats = seatStats(round([{ ...LOSS, result: "bust" }]));

    expect(stats).toMatchObject({ busts: 1, lost: 1 });
  });

  it("counts a surrender as a loss", () => {
    const surrendered = round([
      { ...LOSS, result: "surrender", netCents: -BET_CENTS / 2 },
    ]);

    expect(seatStats(surrendered).lost).toBe(1);
  });

  it.each([
    ["paid", "blackjack", "won"],
    ["taken as even money", "evenMoney", "won"],
    ["pushed", "push", "pushed"],
  ] as const)("counts a natural that's %s", (_, result, outcome) => {
    const stats = seatStats(round([{ ...WIN, natural: true, result }]));

    expect(stats).toMatchObject({ blackjacks: 1, [outcome]: 1 });
  });

  it("wagers a doubled hand's whole bet", () => {
    const doubled = round([
      { ...PUSH, betCents: BET_CENTS * 2, doubled: true },
    ]);

    expect(seatStats(doubled)).toMatchObject({
      doubles: 1,
      wageredCents: BET_CENTS * 2,
    });
  });

  it("counts one split fewer than the round's hands", () => {
    const split = round([WIN, { ...LOSS, hand: 1 }, { ...PUSH, hand: 2 }]);

    expect(seatStats(split)).toMatchObject({ rounds: 1, hands: 3, splits: 2 });
  });

  it("adds paid insurance to the wager and the net", () => {
    const paid = round([LOSS], {
      insurance: [{ seat: SEAT, netCents: BET_CENTS }],
    });

    expect(seatStats(paid)).toMatchObject({
      hands: 1,
      wageredCents: BET_CENTS * 1.5,
      netCents: 0,
    });
  });

  it("takes lost insurance off the round's win", () => {
    const lost = round([WIN], {
      insurance: [{ seat: SEAT, netCents: -BET_CENTS / 2 }],
    });

    expect(seatStats(lost)).toMatchObject({
      wageredCents: BET_CENTS * 1.5,
      netCents: BET_CENTS / 2,
      biggestWinCents: BET_CENTS / 2,
    });
  });

  it("keeps the biggest win at 0 while every round loses", () => {
    expect(seatStats(round([LOSS])).biggestWinCents).toBe(0);
  });

  it("leaves out other seats' hands and insurance", () => {
    const shared = round([WIN, { ...LOSS, seat: OTHER_SEAT, hand: 1 }], {
      insurance: [{ seat: OTHER_SEAT, netCents: -BET_CENTS / 2 }],
    });

    expect(seatStats(shared)).toEqual(seatStats(round([WIN])));
  });

  it("adds nothing for a round the seat sat out", () => {
    const satOut = round([{ ...WIN, seat: OTHER_SEAT }]);

    expect(seatStats(satOut)).toEqual(NO_SEAT_STATS);
  });

  it("adds nothing for a departed player's hands", () => {
    const departed = round([LOSS], { departedSeats: [SEAT] });

    expect(seatStats(departed)).toEqual(NO_SEAT_STATS);
  });
});

describe("addTableRound", () => {
  it("counts a dealer blackjack", () => {
    const stats = addTableRound(
      NO_TABLE_STATS,
      round([LOSS], { dealer: ["HA", "SK"] }),
    );

    expect(stats).toEqual({ rounds: 1, dealerBlackjacks: 1, dealerBusts: 0 });
  });

  it("counts a dealer bust", () => {
    const stats = addTableRound(
      NO_TABLE_STATS,
      round([WIN], { dealer: ["HT", "S6", "DK"] }),
    );

    expect(stats).toEqual({ rounds: 1, dealerBlackjacks: 0, dealerBusts: 1 });
  });

  it("counts only the round when the dealer stands", () => {
    const before = { rounds: 4, dealerBlackjacks: 1, dealerBusts: 2 };

    expect(addTableRound(before, round([WIN]))).toEqual({
      ...before,
      rounds: 5,
    });
  });
});
