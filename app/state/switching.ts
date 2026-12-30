import { atom } from "jotai";

import type { LobbyRefusal } from "@/connection/TableConnection";
import { caughtUpAtom, gameAtom, heldSeatAtom } from "@/state/game";
import {
  canSendAtom,
  isAnsweredAtom,
  rejectionAtom,
  sendActionAtom,
  sentMessageAtom,
} from "@/state/sending";
import {
  leftSeatAtom,
  linkNoticeAtom,
  roundOpenAtom,
  stoppedStatusAtom,
} from "@/state/table";
import { isWalletHeldAtom } from "@/state/wallet";

/** How to get to a table: by a new entry in the tab's history, or by the one Back or Forward was going to. */
export type SwitchMove = "push" | "back" | "forward";

/** The table you're on your way to, or null for the lobby. You're `leaving` while this one gives your money back, `going` once the router can take you there, and it's `failed` when you couldn't leave. */
export const tableSwitchAtom = atom<{
  /** The lobby you're on your way to, or null for the one you're in. */
  readonly lobby: string | null;
  readonly table: string | null;
  readonly status: "leaving" | "going" | "failed";
  readonly move: SwitchMove;
} | null>(null);

/** Whether your seat, or money it hasn't given back yet, keeps you from changing accounts. */
export const isSeatInTheWayAtom = atom(
  (get) =>
    get(stoppedStatusAtom) === null &&
    (get(heldSeatAtom) !== null || get(isWalletHeldAtom)),
);

/** What at this table keeps you from another. */
export type SwitchObstacle = "handInTheWay" | "ballRolling";

/** Why Back or Forward was held, until the bar has it. */
export const switchRefusalAtom = atom<
  SwitchObstacle | LobbyRefusal | "switchFailed" | null
>(null);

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

/** Whether the way to the lobby shows: once the table says you have no seat, has stopped, or takes so long to say that the page shows it's connecting. */
export const isLobbyOfferedAtom = atom((get) => {
  if (get(stoppedStatusAtom) !== null) {
    return true;
  }
  return get(get(gameAtom).latestView) === null
    ? get(linkNoticeAtom) === "connecting"
    : get(heldSeatAtom) === null;
});

/** Whether nothing here has to end before you go: no seat to leave and no money to wait for. */
export const canGoNowAtom = atom(
  (get) =>
    get(stoppedStatusAtom) !== null ||
    (get(canSwitchTableAtom) &&
      get(heldSeatAtom) === null &&
      !get(isWalletHeldAtom)),
);

/**
 * Goes to another table, or to the lobby for null, once your seat here is left and your money is back in
 * your wallet, since no table seats you before then. False when you can't.
 * `lobby` is the code of another lobby.
 */
export const switchTableAtom = atom(
  null,
  (
    get,
    set,
    table: string | null,
    {
      lobby = null,
      move = "push",
    }: { readonly lobby?: string | null; readonly move?: SwitchMove } = {},
  ): boolean => {
    if (!get(canSwitchTableAtom)) {
      return false;
    }
    if (get(canGoNowAtom)) {
      set(tableSwitchAtom, { lobby, table, status: "going", move });
      return true;
    }
    set(rejectionAtom, null);
    set(tableSwitchAtom, { lobby, table, status: "leaving", move });
    if (get(heldSeatAtom) !== null) {
      set(sendActionAtom, { type: "leave" });
    }
    return true;
  },
);
