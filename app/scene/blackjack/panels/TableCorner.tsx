import { useSetAtom } from "jotai";

import { MenuItem } from "@/components/ui/Menu";
import { ReconnectingPlate } from "@/scene/common/hud/ReconnectingPlate";
import { DebtDialog } from "@/scene/common/panels/DebtDialog";
import TableMenu from "@/scene/common/panels/TableMenu";
import Wallet from "@/scene/common/hud/Wallet";
import { strategyPanelAtom } from "@/state/strategyAtoms";

/** Your debt, your wallet and the menu, flush in the corner across from the wordmark, and whether the link to the table is down. */
export default function TableCorner() {
  const setStrategyPanel = useSetAtom(strategyPanelAtom);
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
        <TableMenu rulesLabel="Rules and stats">
          <MenuItem onSelect={() => setStrategyPanel("open")}>
            Basic strategy
          </MenuItem>
        </TableMenu>
      </div>
      <ReconnectingPlate />
    </div>
  );
}
