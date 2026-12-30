import type {
  SeatStats,
  StrategyStats,
  TableStats,
} from "@aceface/engine/blackjack";

import { CURRENCY_NAME, formatCredits, formatNet } from "@/lib/currency";
import type { FactGroup, FactRow } from "@/scene/common/panels/FactList";

const countFormat = new Intl.NumberFormat("en-US");

function countRow(label: string, count: number): FactRow {
  return { label, value: countFormat.format(count) };
}

/** "42 (84%)", rounded down so only a perfect record reads 100%. */
function matchedDecisions({ decisions, basic }: StrategyStats): string {
  const count = countFormat.format(basic);
  return decisions === 0
    ? count
    : `${count} (${Math.floor((basic / decisions) * 100)}%)`;
}

function seatGroups(
  stats: SeatStats,
  strategyStats: StrategyStats,
): ReadonlyArray<FactGroup> {
  return [
    {
      title: "Your hands this visit",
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
      title: "Your bets this visit",
      rows: [
        { label: "Total wagered", value: formatCredits(stats.wageredCents) },
        {
          label: "Net",
          value: `${formatNet(stats.netCents)} ${CURRENCY_NAME}`,
        },
        {
          label: "Biggest net win",
          value: formatCredits(stats.biggestWinCents),
        },
      ],
    },
    {
      title: "Basic strategy",
      rows: [
        countRow("Decisions", strategyStats.decisions),
        { label: "Matched", value: matchedDecisions(strategyStats) },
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
