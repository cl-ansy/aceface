import Wallet from "@/scene/common/hud/Wallet";

/** Your credits, flush in the corner across from the wordmark. */
export function RouletteCorner() {
  return (
    <div
      className="caps text-state bg-surface pointer-events-auto flex
        h-[calc(3rem+env(safe-area-inset-top))] shrink-0 items-center
        pt-[env(safe-area-inset-top)]
        pr-[max(0.75rem,env(safe-area-inset-right))] pl-3"
    >
      <Wallet />
    </div>
  );
}
