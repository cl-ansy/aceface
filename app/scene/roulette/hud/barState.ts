import { atom } from "jotai";

import type { SeatNumber, TableRules } from "@aceface/engine/roulette";

import type { StoppedStatus } from "@/connection/TableConnection";
import { STOPPED_TEXT } from "@/scene/common/hud/StoppedNotice";
import { accountAtom } from "@/state/accountAtoms";
import { bankruptcyOfferAtom, isBrokeAtom } from "@/state/debt";
import type { BankruptcyOffer } from "@/state/debt";
import { displayedRouletteViewAtom, yourSeatAtom } from "@/state/rouletteAtoms";
import { emptySeatsAtom } from "@/state/rouletteSeats";
import { sentMessageAtom } from "@/state/sending";
import { stoppedStatusAtom } from "@/state/table";
import { isWalletKnownAtom, moneyElsewhereAtom } from "@/state/wallet";

const NO_SEATS_LEFT = "Every seat is taken";

/** What the bar is for now. When more than one holds, the first here wins. */
export type BarState =
  | { readonly kind: "stopped"; readonly stopped: StoppedStatus }
  | {
      readonly kind: "broke";
      readonly bankruptcy: BankruptcyOffer;
      readonly isSeated: boolean;
    }
  | { readonly kind: "moneyElsewhere"; readonly table: string }
  | { readonly kind: "noSeat"; readonly title: string }
  /** Every seat is taken, and you have an account to go to another table with. */
  | { readonly kind: "seatsTaken" }
  | {
      readonly kind: "seated";
      readonly rules: TableRules;
      readonly seat: SeatNumber;
    };

const noSeatStateAtom = atom((get): BarState => {
  if (get(sentMessageAtom)?.kind === "sit") {
    return { kind: "noSeat", title: "Taking your seat" };
  }
  if (get(emptySeatsAtom).length === 0) {
    return get(accountAtom) === null
      ? { kind: "noSeat", title: NO_SEATS_LEFT }
      : { kind: "seatsTaken" };
  }
  return {
    kind: "noSeat",
    title: get(isWalletKnownAtom) ? "Take a seat" : "Getting your credits",
  };
});

/** Null until the table's first view, unless the connection has stopped. */
export const barStateAtom = atom((get): BarState | null => {
  const stopped = get(stoppedStatusAtom);
  if (stopped !== null) {
    return { kind: "stopped", stopped };
  }
  const view = get(displayedRouletteViewAtom);
  if (view === null) {
    return null;
  }
  const seat = get(yourSeatAtom);
  if (get(isBrokeAtom)) {
    return {
      kind: "broke",
      bankruptcy: get(bankruptcyOfferAtom),
      isSeated: seat !== null,
    };
  }
  const table = get(moneyElsewhereAtom);
  if (table !== null) {
    return { kind: "moneyElsewhere", table };
  }
  return seat === null
    ? get(noSeatStateAtom)
    : { kind: "seated", rules: view.rules, seat };
});

/** What the bar says in place of the bets, or null while you can make them. */
export function noticeTitle(state: BarState): string | null {
  switch (state.kind) {
    case "stopped":
      return STOPPED_TEXT[state.stopped].title;
    case "broke":
      return "Out of chips";
    case "moneyElsewhere":
      return "Watching";
    case "noSeat":
      return state.title;
    case "seatsTaken":
      return NO_SEATS_LEFT;
    case "seated":
      return null;
  }
}
