import { atom } from "jotai";

import { roulette, SEAT_NUMBERS } from "@aceface/engine/roulette";
import type { SeatNumber } from "@aceface/engine/roulette";

import { caughtUpAtom } from "@/state/game";
import {
  displayedRouletteViewAtom,
  latestRouletteViewAtom,
  yourSeatAtom,
} from "@/state/rouletteAtoms";
import { canSendAtom, rejectionAtom, sentMessageAtom } from "@/state/sending";
import { connectionAtom, lostSeatAtom } from "@/state/table";
import { usableWalletAtom } from "@/state/wallet";

/** How many seats one press of Join asks for before it gives up. */
export const MAX_SITS = 3;

const NO_SEATS: ReadonlyArray<SeatNumber> = Object.freeze([]);

/** The empty seats, by the latest view and the scene's both, so one whose last player still has chips on the felt isn't one. */
export const emptySeatsAtom = atom((get) => {
  const latest = get(latestRouletteViewAtom);
  const displayed = get(displayedRouletteViewAtom);
  return latest === null || displayed === null
    ? NO_SEATS
    : SEAT_NUMBERS.filter(
        (seat) =>
          latest.seats[seat] === undefined &&
          displayed.seats[seat] === undefined,
      );
});

/** The seats asked for since you pressed Join. */
export const askedSeatsAtom = atom<ReadonlyArray<SeatNumber>>([]);

/** Whether the table would seat you, if there's a seat. */
const canSitAtom = atom((get) => {
  const latest = get(latestRouletteViewAtom);
  const wallet = get(usableWalletAtom);
  return (
    latest !== null &&
    wallet !== null &&
    get(yourSeatAtom) === null &&
    get(caughtUpAtom) &&
    roulette.sitRejection(latest.rules, [], wallet.balanceCents) === null &&
    get(canSendAtom)
  );
});

export const canJoinAtom = atom(
  (get) => get(canSitAtom) && get(emptySeatsAtom).length > 0,
);

/** Asks for the first empty seat this press hasn't asked for. False when there's none, or no more to try. */
export const askForSeatAtom = atom(null, (get, set): boolean => {
  const asked = get(askedSeatsAtom);
  const seat = get(emptySeatsAtom).find((each) => !asked.includes(each));
  if (seat === undefined || asked.length >= MAX_SITS || !get(canSitAtom)) {
    return false;
  }
  set(askedSeatsAtom, [...asked, seat]);
  set(rejectionAtom, null);
  set(lostSeatAtom, false);
  set(sentMessageAtom, { kind: "sit" });
  get(connectionAtom)?.sit(seat);
  return true;
});

/** Sits you in the first empty seat, with your whole balance. */
export const joinAtom = atom(null, (_get, set) => {
  set(askedSeatsAtom, []);
  set(askForSeatAtom);
});
