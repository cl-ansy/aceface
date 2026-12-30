import type { ReactNode } from "react";
import { atom, useAtomValue, useSetAtom } from "jotai";
import { LuChevronLeft } from "react-icons/lu";

import { cn } from "@/lib/utils";
import { LOBBY } from "@/scene/common/panels/tableText";
import { accountAtom } from "@/state/accountAtoms";
import {
  canSwitchTableAtom,
  isLobbyOfferedAtom,
  switchTableAtom,
} from "@/state/switching";
import { stoppedStatusAtom } from "@/state/table";

/** Whether the bar starts with the way back to the lobby. Without an account there's no lobby, and at a missing table the bar's main key goes there. */
export const hasLobbyKeyAtom = atom(
  (get) =>
    get(accountAtom) !== null &&
    get(isLobbyOfferedAtom) &&
    get(stoppedStatusAtom) !== "tableMissing",
);

export function LobbyKey({ isOverKeys = false }: { isOverKeys?: boolean }) {
  const canSwitchTable = useAtomValue(canSwitchTableAtom);
  const switchTable = useSetAtom(switchTableAtom);
  return (
    <button
      type="button"
      className={cn(
        `caps text-state focus-visible:focus-ring pb-lip bar:h-15 wide:absolute
        wide:bottom-[max(0.5rem,env(safe-area-inset-bottom))] wide:left-2 flex
        h-14 shrink-0 items-center justify-self-start px-2 -outline-offset-3!
        aria-disabled:cursor-default aria-disabled:opacity-50`,
        isOverKeys && "max-bar:h-11 max-bar:self-center",
        // Over the keys too where they go under it with no title.
        `max-narrow:group-has-[button+button]/body:h-11
        max-bar:group-has-[p]/body:group-has-[button+button]/body:h-11`,
      )}
      // Not disabled, which would drop its focus as your money comes back.
      aria-disabled={!canSwitchTable}
      onClick={() => switchTable(null)}
    >
      <LuChevronLeft aria-hidden className="-ml-1 size-6" />
      {LOBBY}
    </button>
  );
}

/**
 * What the bar holds under its countdown, with Lobby at the bar's left end
 * while you have no seat. From `wide` that's in the bar's left column. One
 * tree throughout, or the lost seat's live region would start over as Lobby
 * comes.
 */
export function BarBody({
  title,
  children,
}: {
  /** On a phone, what a notice is about, over its sentence and keys. */
  title: string | null;
  children: ReactNode;
}) {
  const hasLobbyKey = useAtomValue(hasLobbyKeyAtom);
  return (
    <div
      className={cn(
        "group/body max-bar:flex max-bar:flex-wrap items-end gap-x-2",
        hasLobbyKey &&
          `bar:max-wide:grid
          bar:max-wide:grid-cols-[minmax(max-content,1fr)_minmax(0,var(--spacing-keys))_minmax(0,1fr)]`,
      )}
    >
      {hasLobbyKey && <LobbyKey isOverKeys={title !== null} />}
      {title !== null && (
        <div
          className={cn(
            "caps text-state pb-lip min-w-0 flex-1 self-center pl-1",
            // Apart from Lobby, or the two read as one phrase.
            hasLobbyKey && "text-right",
          )}
        >
          {title}
        </div>
      )}
      <div
        className={cn(
          `bar:mx-auto bar:min-h-15 bar:max-w-keys flex min-h-14 w-full min-w-0
          flex-col justify-center`,
          title === null && "max-bar:flex-1",
          // Two keys don't fit beside Lobby on the narrowest phones, nor a
          // guest's on any, so they go under it.
          title === null &&
            hasLobbyKey &&
            `max-narrow:has-[button+button]:basis-full
            max-bar:has-[p]:has-[button+button]:basis-full`,
        )}
      >
        {children}
      </div>
    </div>
  );
}
