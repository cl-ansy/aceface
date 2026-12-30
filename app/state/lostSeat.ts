import { atom } from "jotai";

import { isBroke } from "@aceface/engine/blackjack";

import { gameAtom, heldSeatAtom } from "@/state/game";
import { pageVisibleAtom } from "@/state/pageVisibility";
import { lostSeatAtom, stoppedStatusAtom } from "@/state/table";
import { moneyElsewhereAtom, walletAtom } from "@/state/wallet";

/** Whether your balance on screen is too little to bet, which holds from the seat you lost until your wallet is reported, when `isBrokeAtom` doesn't. */
const isBalanceTooLowAtom = atom((get) => {
  const view = get(get(gameAtom).latestView);
  const wallet = get(walletAtom);
  return (
    view !== null && wallet !== null && isBroke(wallet.balanceCents, view.rules)
  );
});

/** Whether the bar says you lost your seat. It doesn't when it has more to say about your credits. */
export const isLostSeatShownAtom = atom(
  (get) =>
    get(lostSeatAtom) &&
    get(heldSeatAtom) === null &&
    get(stoppedStatusAtom) === null &&
    get(moneyElsewhereAtom) === null &&
    !get(isBalanceTooLowAtom) &&
    // Filled in as you come back to the tab, which is when a screen reader
    // reads it.
    get(pageVisibleAtom),
);
