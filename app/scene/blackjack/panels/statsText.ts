import type {
  SeatStats,
  StrategyStats,
  TableStats,
} from "@aceface/engine/blackjack";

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

/** "42 (84%)", rounded down so only a perfect record reads 100%. */
function bestPlays({ decisions, best }: StrategyStats): string {
  const count = countFormat.format(best);
  return decisions === 0
    ? count
    : `${count} (${Math.floor((best / decisions) * 100)}%)`;
}

function seatGroups(
  stats: SeatStats,
  strategyStats: StrategyStats,
): ReadonlyArray<FactGroup> {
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
    {
      title: "Basic strategy",
      rows: [
        countRow("Decisions", strategyStats.decisions),
        { label: "Best plays", value: bestPlays(strategyStats) },
      ],
    },
  ];
}

/** Your stats, left out while you hold no seat and have none, then the table's. */
export function statsSummary(
  isSeated: boolean,
  seatStats: SeatStats,
  strategyStats: StrategyStats,
  tableStats: TableStats,
): ReadonlyArray<FactGroup> {
  const showsYours =
    isSeated || seatStats.rounds > 0 || strategyStats.decisions > 0;
  return [
    ...(showsYours ? seatGroups(seatStats, strategyStats) : []),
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
