import { useAtomValue } from "jotai";

import { DebtDialog } from "@/scene/common/panels/DebtDialog";
import { FactList } from "@/scene/common/panels/FactList";
import { StatsDialog } from "@/scene/common/panels/StatsDialog";
import Wallet from "@/scene/common/hud/Wallet";
import TableMenu from "@/scene/common/panels/TableMenu";
import { usePlayersRow } from "@/scene/roulette/panels/Players";
import { useSpinHistoryRow } from "@/scene/roulette/panels/SpinHistory";
import { statsSummary } from "@/scene/roulette/panels/statsText";
import { rouletteStatsAtom } from "@/state/rouletteStats";

function SpinStats() {
  return <FactList groups={[statsSummary(useAtomValue(rouletteStatsAtom))]} />;
}

/** Your debt, your credits, your stats and the menu, flush in the corner across from the wordmark. */
export function RouletteCorner() {
  const dialogRows = [...usePlayersRow(), ...useSpinHistoryRow()];
  return (
    <div
      className="group caps text-state
        tight-corner:has-data-debt:text-side-phone bg-surface
        pointer-events-auto flex shrink-0 items-center
        pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-3"
    >
      <DebtDialog />
      <Wallet />
      <StatsDialog>
        <SpinStats />
      </StatsDialog>
      <TableMenu hasRules dialogRows={dialogRows} />
    </div>
  );
}
