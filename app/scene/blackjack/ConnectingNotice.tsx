import { useAtomValue } from "jotai";
import { LuLoaderCircle } from "react-icons/lu";

import { linkNoticeAtom } from "@/state/blackjackAtoms";

/**
 * Says the first connection is taking a while, over the empty table. It
 * stands above the middle, which the loading bar and Turnstile's box take:
 * the offset is half of Turnstile's box, the taller one, and a gap.
 */
export function ConnectingNotice() {
  const isConnecting = useAtomValue(linkNoticeAtom) === "connecting";
  return (
    // Always here, since a screen reader only reads changes to a live region
    // it already knows.
    <div
      role="status"
      className="fixed inset-x-0 bottom-[calc(50%+6.5rem)] flex justify-center"
    >
      {isConnecting && (
        <div
          className="rounded-panel border-panel bg-surface shadow-panel flex
            items-center gap-3 px-6 py-4 text-xl font-bold"
        >
          <LuLoaderCircle
            aria-hidden
            className="size-6 motion-safe:animate-spin"
          />
          Connecting
        </div>
      )}
    </div>
  );
}
