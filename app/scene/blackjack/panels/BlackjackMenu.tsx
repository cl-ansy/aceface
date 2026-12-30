import { useSetAtom } from "jotai";

import { MenuItem } from "@/components/ui/Menu";
import TableMenu from "@/scene/common/panels/TableMenu";
import { strategyPanelAtom } from "@/state/strategyAtoms";

/** The table's menu, with basic strategy first. */
export function BlackjackMenu() {
  const setStrategyPanel = useSetAtom(strategyPanelAtom);
  return (
    <TableMenu hasRules>
      <MenuItem onSelect={() => setStrategyPanel("open")}>
        Basic strategy
      </MenuItem>
    </TableMenu>
  );
}
