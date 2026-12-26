import { expect, it } from "vitest";

import { spokenRound } from "@/scene/roulette/announce";

const YOU = 1;
const OTHER = 2;
const BET_CENTS = 1000;

function round(netCents: number, seat: 1 | 2 = YOU) {
  return {
    pocket: "17",
    seats: [{ seat, bets: { black: BET_CENTS }, netCents }],
  } as const;
}

it("says what you won", () => {
  expect(spokenRound(round(BET_CENTS), YOU)).toBe(
    "17 black. You won 10 credits.",
  );
});

it("says what you lost", () => {
  expect(spokenRound(round(-BET_CENTS), YOU)).toBe(
    "17 black. You lost 10 credits.",
  );
});

it("says when you broke even", () => {
  expect(spokenRound(round(0), YOU)).toBe("17 black. You broke even.");
});

it("says only the number when you had no bet", () => {
  expect(spokenRound(round(BET_CENTS, OTHER), YOU)).toBe("17 black.");
});

it("says only the number when you have no seat", () => {
  expect(spokenRound(round(BET_CENTS), null)).toBe("17 black.");
});
