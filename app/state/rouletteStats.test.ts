import { expect, it } from "vitest";

import type { Bets, RoundSummary, SeatNumber } from "@aceface/engine/roulette";

import { addSpin, NO_ROULETTE_STATS } from "@/state/rouletteStats";

const YOU = 1;
const OTHER = 2;
const BETS: Bets = { red: 1000, "17": 500 };

function spin(netCents: number, seat: SeatNumber = YOU): RoundSummary {
  return { pocket: "32", seats: [{ seat, bets: BETS, netCents }] };
}

function statsAfter(...spins: ReadonlyArray<RoundSummary>) {
  return spins.reduce(
    (stats, summary) => addSpin(stats, summary, YOU),
    NO_ROULETTE_STATS,
  );
}

it("adds a win to the net and the biggest win", () => {
  expect(statsAfter(spin(500))).toEqual({
    spins: 1,
    wageredCents: 1500,
    netCents: 500,
    biggestWinCents: 500,
  });
});

it("takes a loss off the net and leaves the biggest win at 0", () => {
  expect(statsAfter(spin(-1500))).toEqual({
    spins: 1,
    wageredCents: 1500,
    netCents: -1500,
    biggestWinCents: 0,
  });
});

it("adds nothing for a spin you had no bet in", () => {
  expect(statsAfter(spin(500, OTHER))).toEqual(NO_ROULETTE_STATS);
});

it("keeps the best of several wins", () => {
  const stats = statsAfter(spin(500), spin(2000), spin(-1500), spin(1000));

  expect(stats.biggestWinCents).toBe(2000);
});
