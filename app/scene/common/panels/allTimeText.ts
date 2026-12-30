import type { Wallet } from "@/connection/TableConnection";
import { formatCount } from "@/lib/count";
import { CURRENCY_NAME, formatCredits, formatNet } from "@/lib/currency";
import type { FactGroup } from "@/scene/common/panels/FactList";

const GUEST_NOTE =
  "Your all-time stats are only in this browser. Create an account to keep them.";

/** Your net worth and all your rounds of the game, or nothing until the wallet is known. */
export function allTimeGroups(
  labels: {
    readonly rounds: string;
    readonly net: string;
    readonly biggestWin: string;
  },
  wallet: Wallet | null,
  isGuest: boolean,
): ReadonlyArray<FactGroup> {
  if (wallet === null) {
    return [];
  }
  const { netWorthCents, peakNetWorthCents, gameStats } = wallet;
  return [
    {
      title: "All time",
      rows: [
        { label: "Net worth", value: formatCredits(netWorthCents) },
        { label: "Peak", value: formatCredits(peakNetWorthCents) },
        { label: labels.rounds, value: formatCount(gameStats.rounds) },
        {
          label: labels.net,
          value: `${formatNet(gameStats.netCents)} ${CURRENCY_NAME}`,
        },
        {
          label: labels.biggestWin,
          value: formatCredits(gameStats.biggestWinCents),
        },
      ],
      ...(isGuest && { note: GUEST_NOTE }),
    },
  ];
}
