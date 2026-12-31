import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { SEAT_NUMBERS } from "@aceface/engine/roulette";
import type { SeatNumber } from "@aceface/engine/roulette";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { useOpenerFocus } from "@/components/ui/useOpenerFocus";
import { formatCount } from "@/lib/count";
import { SEAT_COLORS } from "@/lib/seatColors";
import { cn } from "@/lib/utils";
import type { DialogRow } from "@/scene/common/panels/TableMenu";
import { betListAtom } from "@/scene/roulette/hud/betList";
import { playersDialogAtom } from "@/state/playersDialogAtom";
import { isSpinOnScreenAtom, yourSeatAtom } from "@/state/rouletteAtoms";
import { seatNamesAtom } from "@/state/table";

const PLAYERS = "Players";

/** Any shorter, and the heading over eight players would take the room of your second bet. */
export const HEADING_HIDDEN = "[@media(height<621px)]:hidden";

/** Its dot is as dark as the list. */
const DARK_SEAT: SeatNumber = 8;

/** Who's in each seat, by the color of their chips, and how many spins they've played. */
function PlayerList({
  className,
  headingClassName,
}: {
  className: string;
  headingClassName?: string;
}) {
  const names = useAtomValue(seatNamesAtom);
  const yourSeat = useAtomValue(yourSeatAtom);
  const players = SEAT_NUMBERS.flatMap((seat) => {
    const player = names.get(seat);
    return player === undefined ? [] : [{ seat, ...player }];
  });
  return (
    <ul aria-label={PLAYERS} className={className}>
      {players.some(({ rounds }) => rounds !== undefined) && (
        // Each count says its unit to a screen reader.
        <li
          aria-hidden
          className={cn(
            "text-spot text-text-muted text-right",
            headingClassName,
          )}
        >
          Spins
        </li>
      )}
      {players.map(({ seat, name, rounds }) => (
        <li key={seat} className="flex items-center gap-2">
          <span
            aria-hidden
            className={cn(
              "size-3 shrink-0 rounded-full",
              seat === DARK_SEAT && "outline-edge outline-2",
            )}
            style={{ backgroundColor: SEAT_COLORS[seat] }}
          />
          <span className="truncate">{seat === yourSeat ? "You" : name}</span>
          {rounds !== undefined && (
            <span className="text-text-muted ml-auto shrink-0">
              {formatCount(rounds)}
              <span className="sr-only">
                {rounds === 1 ? " spin" : " spins"}
              </span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The list under the corner. A phone has it in a dialog, on its side too. A short window has no room for it over your bets. */
export function PlayersPanel() {
  const isEmpty = useAtomValue(seatNamesAtom).size === 0;
  const hasBets = useAtomValue(betListAtom).rows.length > 0;
  const areBetsShown = useAtomValue(isSpinOnScreenAtom) && hasBets;
  return isEmpty ? null : (
    <PlayerList
      className={cn(
        `caps text-side-phone bg-surface border-line
          bar:[@media(height>=480px)]:flex wide:max-w-56 hidden max-w-48
          flex-col gap-1.5 border-t-2 px-4 py-2`,
        areBetsShown && "beside-wheel:[@media(height<600px)]:hidden!",
      )}
      headingClassName={HEADING_HIDDEN}
    />
  );
}

/** The list's row in the table's menu, on a screen with no room for it under the corner. */
export function usePlayersRow(): ReadonlyArray<DialogRow> {
  const isEmpty = useAtomValue(seatNamesAtom).size === 0;
  const setOpen = useSetAtom(playersDialogAtom);
  return isEmpty
    ? []
    : [
        {
          label: PLAYERS,
          className: "bar:[@media(height>=480px)]:hidden",
          open: () => setOpen(true),
        },
      ];
}

/** The same list, opened from the table's menu. */
export function PlayersDialog() {
  const [isOpen, setOpen] = useAtom(playersDialogAtom);
  const isEmpty = useAtomValue(seatNamesAtom).size === 0;
  const openerFocus = useOpenerFocus(isOpen);
  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      <DialogContent aria-describedby={undefined} {...openerFocus}>
        <DialogTitle>{PLAYERS}</DialogTitle>
        {isEmpty ? (
          <p>Nobody has a seat.</p>
        ) : (
          <PlayerList className="caps text-side flex flex-col gap-3" />
        )}
      </DialogContent>
    </Dialog>
  );
}
