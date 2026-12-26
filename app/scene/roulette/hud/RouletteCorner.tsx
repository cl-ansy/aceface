import { DebtDialog } from "@/scene/common/panels/DebtDialog";
import Wallet from "@/scene/common/hud/Wallet";
import TableMenu from "@/scene/common/panels/TableMenu";
import { usePlayersRow } from "@/scene/roulette/panels/Players";
import { useSpinHistoryRow } from "@/scene/roulette/panels/SpinHistory";
import { useYourBetsRow } from "@/scene/roulette/panels/YourBets";

/** Your debt, your credits and the menu, flush in the corner across from the wordmark. */
export function RouletteCorner() {
  const dialogRows = [
    ...useYourBetsRow(),
    ...usePlayersRow(),
    ...useSpinHistoryRow(),
  ];
  return (
    <div
      // Over the recent numbers' tap area, which reaches up beside it.
      className="caps text-state bg-surface pointer-events-auto z-10 flex
        shrink-0 items-center pt-[env(safe-area-inset-top)]
        pr-[env(safe-area-inset-right)] pl-3"
    >
      <DebtDialog />
      <Wallet />
      <TableMenu rulesLabel="Rules" dialogRows={dialogRows} />
    </div>
  );
}
