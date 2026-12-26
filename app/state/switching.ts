import { atom } from "jotai";

import { tablePath } from "@/connection/tablePath";
import { caughtUpAtom, gameAtom, heldSeatAtom } from "@/state/game";
import {
  canSendAtom,
  isAnsweredAtom,
  rejectionAtom,
  sendActionAtom,
  sentMessageAtom,
} from "@/state/sending";
import { leftSeatAtom, roundOpenAtom, stoppedStatusAtom } from "@/state/table";
import { isWalletHeldAtom } from "@/state/wallet";

/** The table you're on your way to while this one gives your money back, or that you couldn't leave for. */
export const tableSwitchAtom = atom<{
  readonly table: string;
  readonly status: "leaving" | "failed";
} | null>(null);

/** What at this table keeps you from another. */
export type SwitchObstacle = "handInTheWay" | "ballRolling";

/**
 * What keeps you from another table, or null. A page that has stopped can't
 * play a hand, and its last view can say it has a bet out for good.
 */
export const switchObstacleAtom = atom((get): SwitchObstacle | null => {
  if (get(stoppedStatusAtom) !== null) {
    return null;
  }
  const { hasBetOut, isBallRolling } = get(gameAtom);
  if (get(hasBetOut)) {
    return "handInTheWay";
  }
  const isWaitingForBall =
    get(heldSeatAtom) !== null &&
    isBallRolling !== undefined &&
    get(isBallRolling);
  return isWaitingForBall ? "ballRolling" : null;
});

/**
 * How long your money has to come back once your seat is left. It covers the
 * scene catching up too: your leave can start a full table's round that the
 * dealer's blackjack ends, and all of that lands before your wallet shows.
 */
export const SWITCH_TIMEOUT_MS = 20_000;

/** Whether a switch waits only for your money. A hand you left takes as long as its round. */
export const isAwaitingMoneyAtom = atom(
  (get) =>
    get(tableSwitchAtom)?.status === "leaving" &&
    get(sentMessageAtom) === null &&
    get(leftSeatAtom) === null,
);

/** Whether you can leave your seat now, with no bet out and everything that's happened to you landed. */
const canLeaveAtom = atom(
  (get) =>
    get(heldSeatAtom)?.actions.includes("leave") === true &&
    get(caughtUpAtom) &&
    get(roundOpenAtom) &&
    !get(get(gameAtom).hasBetOut) &&
    get(canSendAtom),
);

/** Whether you can go to another table now. */
export const canSwitchTableAtom = atom((get) => {
  if (get(stoppedStatusAtom) !== null) {
    return true;
  }
  if (get(tableSwitchAtom)?.status === "leaving") {
    return false;
  }
  if (get(heldSeatAtom) !== null) {
    return get(canLeaveAtom);
  }
  return get(isWalletHeldAtom) ? get(canSendAtom) : get(isAnsweredAtom);
});

/**
 * Goes to another table, once your seat here is left and your money is back in
 * your wallet, since no table seats you before then. False when you can't.
 */
export const switchTableAtom = atom(
  null,
  (get, set, table: string): boolean => {
    if (!get(canSwitchTableAtom)) {
      return false;
    }
    const isStopped = get(stoppedStatusAtom) !== null;
    const isSeated = get(heldSeatAtom) !== null;
    if (isStopped || (!isSeated && !get(isWalletHeldAtom))) {
      location.assign(tablePath(table));
      return true;
    }
    set(rejectionAtom, null);
    set(tableSwitchAtom, { table, status: "leaving" });
    if (isSeated) {
      set(sendActionAtom, { type: "leave" });
    }
    return true;
  },
);
