import { atom } from "jotai";

import type { SeatNumber, TableRules } from "@aceface/engine/roulette";

import type { StoppedStatus } from "@/connection/TableConnection";
import { GETTING_CREDITS, SEATS_TAKEN } from "@/scene/common/hud/noSeatText";
import { STOPPED_TEXT } from "@/scene/common/hud/StoppedNotice";
import { bankruptcyOfferAtom, isBrokeAtom } from "@/state/debt";
import type { BankruptcyOffer } from "@/state/debt";
import { displayedRouletteViewAtom, yourSeatAtom } from "@/state/rouletteAtoms";
import { emptySeatsAtom } from "@/state/rouletteSeats";
import { sentMessageAtom } from "@/state/sending";
import { stoppedStatusAtom } from "@/state/table";
import { isWalletKnownAtom, moneyElsewhereAtom } from "@/state/wallet";

/** What the bar is for now. When more than one holds, the first here wins. */
export type BarState =
  | { readonly kind: "stopped"; readonly stopped: StoppedStatus }
  | {
      readonly kind: "broke";
      readonly bankruptcy: BankruptcyOffer;
      readonly isSeated: boolean;
    }
  | { readonly kind: "moneyElsewhere"; readonly table: string }
  | { readonly kind: "noSeat"; readonly reason: string | null }
  | {
      readonly kind: "seated";
      readonly rules: TableRules;
      readonly seat: SeatNumber;
    };

const noSeatStateAtom = atom((get): BarState => {
  if (get(sentMessageAtom)?.kind === "sit") {
    return { kind: "noSeat", reason: null };
  }
  if (get(emptySeatsAtom).length === 0) {
    return { kind: "noSeat", reason: SEATS_TAKEN };
  }
  return {
    kind: "noSeat",
    reason: get(isWalletKnownAtom) ? null : GETTING_CREDITS,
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

/** What a notice is about, where its sentence doesn't say. */
export function noticeTitle(state: BarState): string | null {
  switch (state.kind) {
    case "stopped":
      return STOPPED_TEXT[state.stopped].title;
    case "broke":
      return "Out of chips";
    case "moneyElsewhere":
    case "noSeat":
    case "seated":
      return null;
  }
}
