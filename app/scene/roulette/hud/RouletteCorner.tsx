import { useAtomValue } from "jotai";

import { allTimeGroups } from "@/scene/common/panels/allTimeText";
import { DebtDialog } from "@/scene/common/panels/DebtDialog";
import { FactList } from "@/scene/common/panels/FactList";
import { StatsDialog } from "@/scene/common/panels/StatsDialog";
import Wallet from "@/scene/common/hud/Wallet";
import { statsSummary } from "@/scene/roulette/panels/statsText";
import { accountAtom } from "@/state/accountAtoms";
import { rouletteStatsAtom } from "@/state/rouletteStats";
import { walletAtom } from "@/state/wallet";

const ALL_TIME_LABELS = {
  rounds: "Roulette spins",
  net: "Roulette net",
  biggestWin: "Biggest roulette win",
};

function SpinStats() {
  const wallet = useAtomValue(walletAtom);
  const isGuest = useAtomValue(accountAtom)?.email === null;
  const stats = useAtomValue(rouletteStatsAtom);
  return (
    <FactList
      groups={[
        ...allTimeGroups(ALL_TIME_LABELS, wallet, isGuest),
        statsSummary(stats),
      ]}
    />
  );
}

/** Your debt, your credits and your stats, flush in the corner across from the menu. */
export function RouletteCorner() {
  return (
    <div
      className="caps text-state bg-surface pointer-events-auto flex shrink-0
        items-center pt-[env(safe-area-inset-top)]
        pr-[env(safe-area-inset-right)] pl-3"
    >
      <DebtDialog />
      <Wallet />
      <StatsDialog>
        <SpinStats />
      </StatsDialog>
    </div>
  );
}
