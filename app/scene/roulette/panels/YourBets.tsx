import { useLayoutEffect, useRef } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { useOpenerFocus } from "@/components/ui/useOpenerFocus";
import { formatAmount, formatNet } from "@/lib/currency";
import { cn } from "@/lib/utils";
import type { DialogRow } from "@/scene/common/panels/TableMenu";
import { BETS_PANEL_PX } from "@/scene/roulette/camera/views";
import { betListAtom } from "@/scene/roulette/hud/betList";
import type { BetRow } from "@/scene/roulette/hud/betList";
import { betsDialogAtom } from "@/state/betsDialogAtom";

const YOUR_BETS = "Your bets";

function Bet({ name, payout, cents, netCents }: BetRow) {
  const hasLost = netCents !== null && netCents < 0;
  const hasWon = netCents !== null && netCents > 0;
  return (
    <li
      // As wide as if nothing scrolled, or the scroll bar would push the amounts.
      className="grid w-[calc(100cqw-2rem)] grid-cols-[minmax(0,1fr)_auto]
        items-center gap-x-3 py-1.5"
    >
      <span
        className={cn("caps text-side-phone", hasLost && "text-text-muted")}
      >
        {name}
      </span>
      <span
        className={cn(
          "caps text-side-phone text-right",
          hasLost && "text-text-muted",
        )}
      >
        {formatAmount(cents)}
      </span>
      <span className="text-text-muted">{payout}</span>
      {hasWon && (
        <span className="caps text-side-phone bg-accent text-accent-text px-2">
          {formatNet(netCents)}
        </span>
      )}
    </li>
  );
}

/** The part that scrolls. It's a Tab stop, so the arrows can scroll it. */
function BetRows({
  className,
  listClassName,
}: {
  className?: string;
  /** Its foot, which scrolls with the rows. */
  listClassName: string;
}) {
  const { rows } = useAtomValue(betListAtom);
  const hasLanded = rows.some(({ netCents }) => netCents !== null);
  const listRef = useRef<HTMLUListElement>(null);
  // The winning bets go first, which a list scrolled down would leave out of view.
  useLayoutEffect(() => {
    if (hasLanded && listRef.current !== null) {
      listRef.current.scrollTop = 0;
    }
  }, [hasLanded]);
  return (
    <div className={cn("@container flex min-h-0 flex-col", className)}>
      <ul
        ref={listRef}
        aria-label={YOUR_BETS}
        tabIndex={0}
        // Thin, so the scroll bar fits in the margin right of the amounts.
        className={cn(
          `focus-visible:focus-ring min-h-0 [scrollbar-width:thin]
          overflow-y-auto pl-4 -outline-offset-3! outline-none`,
          listClassName,
        )}
      >
        {rows.map((row) => (
          <Bet key={row.spotId} {...row} />
        ))}
      </ul>
    </div>
  );
}

/** Your bets under the corner, on a window with room beside the layout. The rest have them in a dialog. */
export function YourBetsPanel() {
  const { rows, totalCents } = useAtomValue(betListAtom);
  return rows.length === 0 ? null : (
    <div
      style={{ width: BETS_PANEL_PX }}
      className="bg-surface border-line beside-layout:flex pointer-events-auto
        hidden min-h-0 flex-col border-t-2"
    >
      <div
        className="caps text-side-phone border-line flex shrink-0
          justify-between gap-3 border-b-2 px-4 py-2"
      >
        <h2 className="text-text-muted">{YOUR_BETS}</h2>
        <span>{formatAmount(totalCents)}</span>
      </div>
      <BetRows listClassName="pb-1" />
    </div>
  );
}

/** The list's row in the table's menu, on a window with no room for it beside the layout. */
export function useYourBetsRow(): ReadonlyArray<DialogRow> {
  const isEmpty = useAtomValue(betListAtom).rows.length === 0;
  const setOpen = useSetAtom(betsDialogAtom);
  return isEmpty
    ? []
    : [
        {
          label: YOUR_BETS,
          className: "beside-layout:hidden",
          open: () => setOpen(true),
        },
      ];
}

/** The same list, opened from the table's menu. */
export function YourBetsDialog() {
  const [isOpen, setOpen] = useAtom(betsDialogAtom);
  const { rows, totalCents } = useAtomValue(betListAtom);
  const openerFocus = useOpenerFocus(isOpen);
  const isEmpty = rows.length === 0;
  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      <DialogContent
        aria-describedby={undefined}
        // The rows scroll down to the screen's edge, and have the sheet's foot after the last one.
        className={cn(!isEmpty && "bar:pb-0 pb-0")}
        {...openerFocus}
      >
        <div className="flex shrink-0 items-center gap-3 pr-12">
          <DialogTitle className="pr-0">{YOUR_BETS}</DialogTitle>
          {!isEmpty && (
            <span className="caps text-title-phone bar:text-title">
              {formatAmount(totalCents)}
            </span>
          )}
        </div>
        {isEmpty ? (
          <p>You have no bets down.</p>
        ) : (
          // Into the sheet's margins, so neither the scroll bar nor the focus ring is drawn over a bet.
          <BetRows
            className="-mx-4"
            listClassName="bar:pb-[max(1.5rem,env(safe-area-inset-bottom))] pb-[max(1rem,env(safe-area-inset-bottom))]"
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
