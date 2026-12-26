import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { SEAT_NUMBERS } from "@aceface/engine/roulette";
import type { SeatNumber } from "@aceface/engine/roulette";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { useOpenerFocus } from "@/components/ui/useOpenerFocus";
import { SEAT_COLORS } from "@/lib/seatColors";
import { cn } from "@/lib/utils";
import type { DialogRow } from "@/scene/common/panels/TableMenu";
import { playersDialogAtom } from "@/state/playersDialogAtom";
import { yourSeatAtom } from "@/state/rouletteAtoms";
import { seatNamesAtom } from "@/state/table";

const PLAYERS = "Players";

/** Its dot is as dark as the list. */
const DARK_SEAT: SeatNumber = 8;

/** Who's in each seat, by the color of their chips. */
function PlayerList({ className }: { className: string }) {
  const names = useAtomValue(seatNamesAtom);
  const yourSeat = useAtomValue(yourSeatAtom);
  return (
    <ul aria-label={PLAYERS} className={className}>
      {SEAT_NUMBERS.filter((seat) => names.has(seat)).map((seat) => (
        <li key={seat} className="flex items-center gap-2">
          <span
            aria-hidden
            className={cn(
              "size-3 shrink-0 rounded-full",
              seat === DARK_SEAT && "outline-edge outline-2",
            )}
            style={{ backgroundColor: SEAT_COLORS[seat] }}
          />
          <span className="truncate">
            {seat === yourSeat ? "You" : names.get(seat)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The list under the corner. A phone has it in a dialog, on its side too. */
export function PlayersPanel() {
  const isEmpty = useAtomValue(seatNamesAtom).size === 0;
  return isEmpty ? null : (
    <PlayerList
      className="caps text-side-phone bg-surface border-line
        bar:[@media(height>=480px)]:flex wide:max-w-56 hidden max-w-48 flex-col
        gap-1.5 border-t-2 px-4 py-2"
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
