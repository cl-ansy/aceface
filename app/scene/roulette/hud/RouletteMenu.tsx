import TableMenu from "@/scene/common/panels/TableMenu";
import { usePlayersRow } from "@/scene/roulette/panels/Players";
import { useSpinHistoryRow } from "@/scene/roulette/panels/SpinHistory";

/** The table's menu, with the lists a small window has no room for first. */
export function RouletteMenu() {
  const dialogRows = [...usePlayersRow(), ...useSpinHistoryRow()];
  return <TableMenu hasRules dialogRows={dialogRows} />;
}
