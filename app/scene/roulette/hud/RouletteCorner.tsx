import Wallet from "@/scene/common/hud/Wallet";
import TableMenu from "@/scene/common/panels/TableMenu";

/** Your credits and the menu, flush in the corner across from the wordmark. */
export function RouletteCorner() {
  return (
    <div
      className="caps text-state bg-surface pointer-events-auto flex shrink-0
        items-center pt-[env(safe-area-inset-top)]
        pr-[env(safe-area-inset-right)] pl-3"
    >
      <Wallet />
      <TableMenu rulesLabel="Rules" />
    </div>
  );
}
