import { useAtomValue } from "jotai";

import { cn } from "@/lib/utils";
import { placeLinkNoticeAtom } from "@/state/lobby";

/** Says the link to the table is down, on a plate that hangs from the corner. */
export function ReconnectingPlate() {
  const isReconnecting = useAtomValue(placeLinkNoticeAtom) === "reconnecting";
  return (
    // Always here, since a screen reader only reads changes to a live region
    // it already knows.
    <div
      role="status"
      className={cn(
        `caps text-side-phone text-error bg-surface border-line
        pointer-events-auto flex h-9 items-center border-t-2 px-4`,
        !isReconnecting && "sr-only",
      )}
    >
      {isReconnecting && "Reconnecting"}
    </div>
  );
}
