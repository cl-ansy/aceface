import type { SeatStats, TableStats } from "@aceface/engine/blackjack";

import { CURRENCY_NAME, formatCredits, formatNet } from "@/lib/currency";

type FactRow = {
  readonly label: string;
  readonly value: string;
};

/** A titled list of facts, as the rules dialog shows them. */
export type FactGroup = {
  readonly title: string;
  readonly rows: ReadonlyArray<FactRow>;
};

const countFormat = new Intl.NumberFormat("en-US");

function countRow(label: string, count: number): FactRow {
  return { label, value: countFormat.format(count) };
}

function seatGroups(stats: SeatStats): ReadonlyArray<FactGroup> {
  return [
    {
      title: "Your hands",
      rows: [
        countRow("Rounds played", stats.rounds),
        countRow("Hands played", stats.hands),
        countRow("Won", stats.won),
        countRow("Lost", stats.lost),
        countRow("Pushed", stats.pushed),
        countRow("Blackjacks", stats.blackjacks),
        countRow("Busts", stats.busts),
        countRow("Doubles", stats.doubles),
        countRow("Splits", stats.splits),
      ],
    },
    {
      title: "Your bets",
      rows: [
        { label: "Total wagered", value: formatCredits(stats.wageredCents) },
        {
          label: "Net",
          value: `${formatNet(stats.netCents)} ${CURRENCY_NAME}`,
        },
        {
          label: "Biggest win in a round",
          value: formatCredits(stats.biggestWinCents),
        },
      ],
    },
  ];
}

/** Your seat's stats, null for a spectator, then the table's. */
export function statsSummary(
  seatStats: SeatStats | null,
  tableStats: TableStats,
): ReadonlyArray<FactGroup> {
  return [
    ...(seatStats === null ? [] : seatGroups(seatStats)),
    {
      title: "The table",
      rows: [
        countRow("Rounds dealt", tableStats.rounds),
        countRow("Dealer blackjacks", tableStats.dealerBlackjacks),
        countRow("Dealer busts", tableStats.dealerBusts),
      ],
    },
  ];
}
