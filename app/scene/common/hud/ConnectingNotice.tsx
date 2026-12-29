import { useAtomValue } from "jotai";

import { placeLinkNoticeAtom } from "@/state/lobby";

/**
 * Says the first connection is taking a while, over the empty table. It
 * stands above the middle, which the loading bar and Turnstile's box take:
 * the offset is half of Turnstile's box, the taller one, and a gap.
 */
export function ConnectingNotice() {
  const isConnecting = useAtomValue(placeLinkNoticeAtom) === "connecting";
  return (
    // Always here, since a screen reader only reads changes to a live region
    // it already knows.
    <div role="status" className="fixed inset-x-0 bottom-[calc(50%+6.5rem)]">
      {isConnecting && (
        <div className="caps text-state bg-surface py-3 text-center">
          Connecting
        </div>
      )}
    </div>
  );
}
