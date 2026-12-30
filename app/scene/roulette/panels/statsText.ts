import { CURRENCY_NAME, formatCredits, formatNet } from "@/lib/currency";
import type { FactGroup } from "@/scene/common/panels/FactList";
import type { RouletteStats } from "@/state/rouletteStats";

const countFormat = new Intl.NumberFormat("en-US");

export function statsSummary(stats: RouletteStats): FactGroup {
  return {
    title: "Your spins this visit",
    rows: [
      { label: "Spins played", value: countFormat.format(stats.spins) },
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
  };
}
