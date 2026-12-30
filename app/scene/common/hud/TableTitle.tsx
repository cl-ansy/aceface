import { useAtomValue, useSetAtom } from "jotai";
import { LuChevronLeft } from "react-icons/lu";

import Wordmark from "@/scene/common/hud/Wordmark";
import { LOBBY } from "@/scene/common/panels/tableText";
import { accountAtom } from "@/state/accountAtoms";
import {
  canSwitchTableAtom,
  isLobbyOfferedAtom,
  switchTableAtom,
} from "@/state/switching";

/** The wordmark, with the way back to the lobby beside it, or in its place on a phone, while you have no seat to leave first. */
export function TableTitle() {
  const hasAccount = useAtomValue(accountAtom) !== null;
  const isOffered = useAtomValue(isLobbyOfferedAtom);
  const canSwitchTable = useAtomValue(canSwitchTableAtom);
  const switchTable = useSetAtom(switchTableAtom);
  if (!hasAccount || !isOffered) {
    return <Wordmark />;
  }
  return (
    <div className="flex min-w-0 flex-1 items-start">
      <div
        className="max-bar:hidden flex
          w-[calc(8.875rem+env(safe-area-inset-left))] shrink-0"
      >
        <Wordmark />
      </div>
      <div
        className="bg-surface max-bar:pl-[env(safe-area-inset-left)] flex
          min-w-0 pt-[env(safe-area-inset-top)]"
      >
        {/* With a debt the corner can leave a narrow phone no room for the
            word. Then it wraps to a line that's cut off, and the chevron stays. */}
        <button
          type="button"
          className="caps text-side-phone bar:text-side focus-visible:focus-ring
            pointer-events-auto flex h-12 min-w-11 flex-wrap content-start
            overflow-hidden px-3 -outline-offset-3! disabled:opacity-50"
          disabled={!canSwitchTable}
          onClick={() => switchTable(null)}
        >
          <LuChevronLeft aria-hidden className="-ml-1 h-12 w-6" />
          <span className="leading-12">{LOBBY}</span>
        </button>
      </div>
    </div>
  );
}
