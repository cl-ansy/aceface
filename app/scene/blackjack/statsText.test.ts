import { describe, expect, it } from "vitest";

import type { SeatStats, TableStats } from "@aceface/engine/blackjack";

import { statsSummary } from "@/scene/blackjack/statsText";

// Every count differs, so a row showing the wrong one fails.
const SEAT_STATS: SeatStats = {
  rounds: 1200,
  hands: 1300,
  won: 600,
  lost: 590,
  pushed: 110,
  blackjacks: 55,
  busts: 210,
  doubles: 120,
  splits: 100,
  wageredCents: 250_050,
  netCents: 1500,
  biggestWinCents: 30_000,
};
const TABLE_STATS: TableStats = {
  rounds: 1250,
  dealerBlackjacks: 60,
  dealerBusts: 350,
};

describe("statsSummary", () => {
  it("shows every stat with its value", () => {
    const rows = statsSummary(SEAT_STATS, TABLE_STATS).flatMap((group) =>
      group.rows.map(({ label, value }) => [label, value]),
    );

    expect(rows).toEqual([
      ["Rounds played", "1,200"],
      ["Hands played", "1,300"],
      ["Won", "600"],
      ["Lost", "590"],
      ["Pushed", "110"],
      ["Blackjacks", "55"],
      ["Busts", "210"],
      ["Doubles", "120"],
      ["Splits", "100"],
      ["Total wagered", "2,500.50 credits"],
      ["Net", "+15 credits"],
      ["Biggest win in a round", "300 credits"],
      ["Rounds dealt", "1,250"],
      ["Dealer blackjacks", "60"],
      ["Dealer busts", "350"],
    ]);
  });

  it("shows a spectator only the table's stats", () => {
    const titles = statsSummary(null, TABLE_STATS).map(({ title }) => title);

    expect(titles).toEqual(["The table"]);
  });
});
