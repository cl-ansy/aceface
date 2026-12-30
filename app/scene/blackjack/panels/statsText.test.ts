import { describe, expect, it } from "vitest";

import type {
  SeatStats,
  StrategyStats,
  TableStats,
} from "@aceface/engine/blackjack";
import { NO_SEAT_STATS, NO_STRATEGY_STATS } from "@aceface/engine/blackjack";

import { statsSummary } from "@/scene/blackjack/panels/statsText";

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
const STRATEGY_STATS: StrategyStats = { decisions: 1400, basic: 1399 };
const TABLE_STATS: TableStats = {
  rounds: 1250,
  dealerBlackjacks: 60,
  dealerBusts: 350,
};

describe("statsSummary", () => {
  it("shows every stat with its value", () => {
    const rows = statsSummary(
      true,
      SEAT_STATS,
      STRATEGY_STATS,
      TABLE_STATS,
    ).flatMap((group) => group.rows.map(({ label, value }) => [label, value]));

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
      ["Biggest net win", "300 credits"],
      ["Decisions", "1,400"],
      ["Matched", "1,399 (99%)"],
      ["Rounds dealt", "1,250"],
      ["Dealer blackjacks", "60"],
      ["Dealer busts", "350"],
    ]);
  });

  it("leaves the percentage out before your first decision", () => {
    const rows = statsSummary(
      true,
      SEAT_STATS,
      { decisions: 0, basic: 0 },
      TABLE_STATS,
    ).flatMap((group) => group.rows);

    expect(rows.find(({ label }) => label === "Matched")?.value).toBe("0");
  });

  const YOUR_TITLES = [
    "Your hands this visit",
    "Your bets this visit",
    "Basic strategy",
  ];

  it("shows only the table's stats to a spectator with none", () => {
    const groups = statsSummary(
      false,
      NO_SEAT_STATS,
      NO_STRATEGY_STATS,
      TABLE_STATS,
    );

    expect(groups.map(({ title }) => title)).toEqual(["The table"]);
  });

  it("keeps your rounds once you've left your seat", () => {
    const groups = statsSummary(
      false,
      SEAT_STATS,
      NO_STRATEGY_STATS,
      TABLE_STATS,
    );

    expect(groups.map(({ title }) => title)).toEqual([
      ...YOUR_TITLES,
      "The table",
    ]);
  });

  it("keeps your decisions once you've left before a round counted", () => {
    const groups = statsSummary(
      false,
      NO_SEAT_STATS,
      STRATEGY_STATS,
      TABLE_STATS,
    );

    expect(groups.map(({ title }) => title)).toEqual([
      ...YOUR_TITLES,
      "The table",
    ]);
  });
});
