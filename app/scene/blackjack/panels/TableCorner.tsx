import { useAtomValue } from "jotai";

import { statsSummary } from "@/scene/blackjack/panels/statsText";
import { ReconnectingPlate } from "@/scene/common/hud/ReconnectingPlate";
import { DebtDialog } from "@/scene/common/panels/DebtDialog";
import { FactList } from "@/scene/common/panels/FactList";
import { StatsDialog } from "@/scene/common/panels/StatsDialog";
import Wallet from "@/scene/common/hud/Wallet";
import {
  seatStatsAtom,
  strategyStatsAtom,
  tableStatsAtom,
  yourSeatAtom,
} from "@/state/blackjackAtoms";

function StatsList() {
  const isSeated = typeof useAtomValue(yourSeatAtom) === "number";
  const seatStats = useAtomValue(seatStatsAtom);
  const strategyStats = useAtomValue(strategyStatsAtom);
  const tableStats = useAtomValue(tableStatsAtom);
  return (
    <FactList
      groups={statsSummary(isSeated, seatStats, strategyStats, tableStats)}
    />
  );
}

/** Your debt, your wallet and your stats, flush in the corner across from the menu, and whether the link to the table is down. */
export default function TableCorner() {
  return (
    <div className="flex shrink-0 flex-col items-end">
      <div
        className="caps text-state bg-surface pointer-events-auto flex
          items-center pt-[env(safe-area-inset-top)]
          pr-[env(safe-area-inset-right)] pl-3"
      >
        {/* Ahead of the wallet, so the first marker leaves the wallet where it was. */}
        <DebtDialog />
        <Wallet />
        <StatsDialog>
          <StatsList />
        </StatsDialog>
      </div>
      <ReconnectingPlate />
    </div>
  );
}
