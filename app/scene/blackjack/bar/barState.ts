import type {
  LegalAction,
  PublicView,
  SeatNumber,
} from "@aceface/engine/blackjack";
import { SEAT_NUMBERS } from "@aceface/engine/blackjack";

import type { StoppedStatus } from "@/connection/TableConnection";
import { offerFor } from "@/scene/blackjack/bar/actionSlots";
import type { Offer } from "@/scene/blackjack/bar/actionSlots";
import type { ChipWindow } from "@/scene/blackjack/bar/chipWindow";
import { OPEN_FOR_BETS } from "@/state/blackjackAtoms";
import type { BankruptcyOffer } from "@/state/blackjackAtoms";

/** What the bar is for now. When more than one holds, the first here wins. */
export type BarState =
  | {
      readonly kind: "stopped";
      readonly stopped: StoppedStatus;
      readonly offersTables: boolean;
    }
  | {
      readonly kind: "broke";
      readonly bankruptcy: BankruptcyOffer;
      readonly isSeated: boolean;
    }
  | { readonly kind: "moneyElsewhere"; readonly tableId: string }
  /** Every seat is taken, and you have an account to go to another table with. */
  | { readonly kind: "seatsTaken" }
  | {
      readonly kind: "noSeat";
      readonly hasEmptySeat: boolean;
      readonly isLastHandOut: boolean;
    }
  | {
      readonly kind: "buildingBet";
      readonly view: PublicView;
      readonly seat: SeatNumber;
      readonly chipRow: ChipWindow;
      readonly isSittingOut: boolean;
    }
  | {
      readonly kind: "betPlaced";
      readonly view: PublicView;
      readonly seat: SeatNumber;
      readonly betCents: number;
    }
  | {
      readonly kind: "offer";
      readonly offer: Offer;
      /** What insurance costs, null for even money. */
      readonly insuranceCents: number | null;
    }
  /** Everything else in a seat, waiting for the deal or another player included. */
  | {
      readonly kind: "playing";
      readonly view: PublicView;
      readonly seat: SeatNumber;
      readonly isYourTurn: boolean;
      readonly canSurrender: boolean;
    };

export type BarInput = {
  /** As the scene shows it. */
  readonly view: PublicView | null;
  readonly seat: SeatNumber | null;
  readonly stopped: StoppedStatus | null;
  readonly offered: ReadonlyArray<LegalAction>;
  readonly chipRow: ChipWindow | null;
  readonly isBroke: boolean;
  readonly bankruptcy: BankruptcyOffer;
  readonly moneyElsewhere: string | null;
  readonly hasAccount: boolean;
  readonly hasWallet: boolean;
  readonly hasLeftHand: boolean;
};

function unseatedState(
  view: PublicView,
  { hasAccount, hasWallet, hasLeftHand }: BarInput,
): BarState {
  const hasEmptySeat = SEAT_NUMBERS.some(
    (seat) => view.seats[seat] === undefined,
  );
  // After a reload nothing says a hand someone left is yours, but the table
  // reports no wallet until it has paid you for one.
  const isLastHandOut =
    hasLeftHand || (!hasWallet && (view.round?.departedSeats.length ?? 0) > 0);
  return hasAccount && !hasEmptySeat && !isLastHandOut
    ? { kind: "seatsTaken" }
    : { kind: "noSeat", hasEmptySeat, isLastHandOut };
}

function seatedState(
  view: PublicView,
  seat: SeatNumber,
  { offered, chipRow }: BarInput,
): BarState {
  if (OPEN_FOR_BETS.has(view.phase)) {
    const yours = view.seats[seat];
    const betCents = yours?.betCents ?? null;
    if (betCents !== null) {
      return { kind: "betPlaced", view, seat, betCents };
    }
    if (chipRow !== null) {
      const isSittingOut = yours?.satOut === true;
      return { kind: "buildingBet", view, seat, chipRow, isSittingOut };
    }
  }
  const offer = offerFor(offered);
  if (offer !== null) {
    const insuranceCents =
      view.round?.insurance
        .filter((each) => each.kind === "insurance")
        .find((each) => each.seat === seat)?.amountCents ?? null;
    return { kind: "offer", offer, insuranceCents };
  }
  return {
    kind: "playing",
    view,
    seat,
    isYourTurn: offered.includes("stand"),
    canSurrender: offered.includes("surrender"),
  };
}

/** Null until the table's first view, unless the connection has stopped. */
export function barState(input: BarInput): BarState | null {
  const { view, seat, stopped, isBroke, bankruptcy, moneyElsewhere } = input;
  if (stopped !== null) {
    const offersTables = stopped === "tableFull" && input.hasAccount;
    return { kind: "stopped", stopped, offersTables };
  }
  if (view === null) {
    return null;
  }
  if (isBroke) {
    return { kind: "broke", bankruptcy, isSeated: seat !== null };
  }
  if (moneyElsewhere !== null) {
    return { kind: "moneyElsewhere", tableId: moneyElsewhere };
  }
  return seat === null
    ? unseatedState(view, input)
    : seatedState(view, seat, input);
}

/**
 * Where the title goes under `wide`. A notice takes it into the bar on a
 * phone, a plate is on the table, and with the keys only a screen reader gets
 * it, since they say it's your move.
 */
export function titlePlace(state: BarState): "notice" | "plate" | "keys" {
  switch (state.kind) {
    case "stopped":
    case "broke":
    case "moneyElsewhere":
    case "seatsTaken":
    case "noSeat":
      return "notice";
    case "buildingBet":
      return state.isSittingOut ? "plate" : "keys";
    case "playing":
      return state.isYourTurn ? "keys" : "plate";
    case "betPlaced":
    case "offer":
      return "plate";
  }
}

/** Whether the table is waiting for you. A bet is only yours to make once it can go in. */
export function isYourMove(state: BarState, placingBet: boolean): boolean {
  switch (state.kind) {
    case "buildingBet":
      return placingBet && !state.isSittingOut;
    case "offer":
      return true;
    case "playing":
      return state.isYourTurn;
    case "stopped":
    case "broke":
    case "moneyElsewhere":
    case "seatsTaken":
    case "noSeat":
    case "betPlaced":
      return false;
  }
}
