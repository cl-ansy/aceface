import { useLayoutEffect, useRef } from "react";
import type { CSSProperties, ReactNode } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { useOpenerFocus } from "@/components/ui/useOpenerFocus";
import { focusBar } from "@/lib/barFocus";
import { formatAmount, formatNet } from "@/lib/currency";
import { cn } from "@/lib/utils";
import {
  BETS_OVER_BAR,
  BETS_PANEL_PX,
  SHORT_BETS_OVER_BAR,
} from "@/scene/roulette/camera/views";
import { betListAtom } from "@/scene/roulette/hud/betList";
import type { BetRow } from "@/scene/roulette/hud/betList";
import { betsDialogAtom } from "@/state/betsDialogAtom";
import { isSpinOnScreenAtom } from "@/state/rouletteAtoms";

const YOUR_BETS = "Your bets";

const OVER_BAR_SIZES: CSSProperties & Record<`--${string}`, string> = {
  "--bets-height": `${BETS_OVER_BAR.height}px`,
  "--bets-gap": `${BETS_OVER_BAR.gap}px`,
  "--short-bets-height": `${SHORT_BETS_OVER_BAR.height}px`,
  "--short-bets-gap": `${SHORT_BETS_OVER_BAR.gap}px`,
};

/** The size of a name and an amount, larger for a spin on a window with room beside the layout. */
function useBetSize(): string {
  return useAtomValue(isSpinOnScreenAtom)
    ? "text-side-phone beside-layout:text-state"
    : "text-side-phone";
}

function Bet({
  name,
  payout,
  cents,
  netCents,
  isOneLine,
}: BetRow & { isOneLine: boolean }) {
  const size = useBetSize();
  const hasLost = netCents !== null && netCents < 0;
  const hasWon = netCents !== null && netCents > 0;
  return (
    <li
      // As wide as if nothing scrolled, or the scroll bar would push the amounts.
      className={cn(
        "w-[calc(100cqw-2rem)] items-center py-1.5",
        isOneLine
          ? "flex gap-x-2"
          : `grid grid-flow-col grid-cols-[minmax(0,1fr)_auto]
            grid-rows-[auto_auto] gap-x-3`,
      )}
    >
      <span className={cn("caps", size, hasLost && "text-text-muted")}>
        {name}
      </span>
      <span className={cn("text-text-muted", isOneLine && "mr-auto shrink-0")}>
        {payout}
      </span>
      <span
        className={cn(
          "caps text-right",
          size,
          hasLost && "text-text-muted",
          isOneLine && "order-last shrink-0",
        )}
      >
        {formatAmount(cents)}
      </span>
      {hasWon && (
        <span
          className={cn(
            "caps bg-accent text-accent-text px-2",
            size,
            isOneLine && "shrink-0",
          )}
        >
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
  isOneLine = false,
}: {
  className?: string;
  /** With what a bet pays beside its name, and what it won beside its amount. */
  isOneLine?: boolean;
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
          <Bet key={row.spotId} {...row} isOneLine={isOneLine} />
        ))}
      </ul>
    </div>
  );
}

/** The title and the total, which stay put over the rows. */
function PanelHead() {
  const { totalCents } = useAtomValue(betListAtom);
  return (
    <div
      className="caps text-side-phone border-line flex shrink-0 items-baseline
        justify-between gap-3 border-b-2 px-4 py-2"
    >
      <h2 className="text-text-muted">{YOUR_BETS}</h2>
      <span className={useBetSize()}>{formatAmount(totalCents)}</span>
    </div>
  );
}

/** A list that comes and goes by itself. If the keyboard is on it as it goes, the bar gets its focus. */
function Panel({
  className,
  style,
  children,
}: {
  className: string;
  style: CSSProperties;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  // Its classes can hide it with the list still in the page.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (panel?.contains(document.activeElement) && !panel.checkVisibility()) {
      focusBar();
    }
  }, [className]);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    return () => {
      if (panel?.contains(document.activeElement)) {
        focusBar();
      }
    };
  }, []);
  return (
    <div
      ref={panelRef}
      style={style}
      className={cn(
        "bg-surface border-line pointer-events-auto min-h-0 flex-col border-t-2",
        className,
      )}
    >
      <PanelHead />
      {children}
    </div>
  );
}

/** Your bets under the corner, on a window with room beside the layout, or beside the wheel for a spin. The rest have them in a dialog, and above the bar for a spin. */
export function YourBetsPanel() {
  const isEmpty = useAtomValue(betListAtom).rows.length === 0;
  const isSpinOnScreen = useAtomValue(isSpinOnScreenAtom);
  return isEmpty ? null : (
    <Panel
      style={{ width: `calc(${BETS_PANEL_PX}px + env(safe-area-inset-right))` }}
      className={cn(
        "hidden pr-[env(safe-area-inset-right)]",
        isSpinOnScreen ? "beside-wheel:flex" : "beside-layout:flex",
      )}
    >
      <BetRows listClassName="pb-1" />
    </Panel>
  );
}

/** Your bets above the bar for a spin, on a window with no room beside the wheel. */
export function YourBetsOverBar() {
  const isEmpty = useAtomValue(betListAtom).rows.length === 0;
  const isSpinOnScreen = useAtomValue(isSpinOnScreenAtom);
  return isEmpty || !isSpinOnScreen ? null : (
    <Panel
      style={OVER_BAR_SIZES}
      className="max-w-keys beside-wheel:hidden mx-auto mt-auto mb-(--bets-gap)
        flex max-h-(--bets-height) w-full
        [@media(height<640px)]:mb-(--short-bets-gap)
        [@media(height<640px)]:max-h-(--short-bets-height)"
    >
      <BetRows isOneLine listClassName="pb-1" />
    </Panel>
  );
}

/** Over the bar's plate while it says how your bets stand, and larger than it. It opens the list on a window with no room for it beside the layout. */
export function YourBetsButton({
  labelId,
}: {
  /** What the plate says, which names it. */
  labelId: string;
}) {
  const setOpen = useSetAtom(betsDialogAtom);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // It goes when the plate says something else, such as that bets are locked.
  useLayoutEffect(() => {
    const button = buttonRef.current;
    return () => {
      if (document.activeElement === button) {
        focusBar();
      }
    };
  }, []);
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-haspopup="dialog"
      aria-labelledby={labelId}
      onClick={() => setOpen(true)}
      // On an upright phone it grows away from Undo, which is right under it.
      className="peer beside-layout:hidden max-bar:portrait:-top-3
        max-bar:portrait:-bottom-1 wide:inset-y-0 pointer-events-auto absolute
        inset-x-0 -inset-y-1 outline-none"
    />
  );
}

/** The same list, opened from the bar's plate. */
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
