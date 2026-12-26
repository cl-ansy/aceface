import { atom } from "jotai";

import { CENTS_PER_CREDIT, isBroke } from "@aceface/engine/blackjack";

import { SessionEndedError } from "@/session/walletRequests";
import {
  caughtUpAtom,
  gameAtom,
  heldSeatAtom,
  latestBalanceCentsAtom,
} from "@/state/game";
import {
  ANSWER_TIMEOUT_MS,
  askedMarkerAtom,
  bankruptcyStatusAtom,
  canSendAtom,
  markerKeyAtom,
  rejectionAtom,
  repaymentAtom,
} from "@/state/sending";
import type { Rejection } from "@/state/sending";
import { connectionAtom, leftSeatAtom, lostSeatAtom } from "@/state/table";
import { latestWalletAtom, usableWalletAtom, walletAtom } from "@/state/wallet";

/** The table's refusals count from 1. */
const SESSION_ENDED: Rejection = { id: 0, reason: "sessionEnded", sent: null };

export const takeMarkerAtom = atom(null, (get, set) => {
  const connection = get(connectionAtom);
  if (connection === null || !get(canTakeMarkerAtom)) {
    return;
  }
  const asked = Symbol("marker");
  const key = get(markerKeyAtom) ?? crypto.randomUUID();
  const end = () => {
    if (get(askedMarkerAtom) === asked) {
      set(askedMarkerAtom, null);
    }
  };
  set(rejectionAtom, null);
  set(lostSeatAtom, null);
  set(askedMarkerAtom, asked);
  set(markerKeyAtom, key);
  // A yes can come before the credits it's about, so it ends nothing. The
  // timer does if they never come.
  setTimeout(end, ANSWER_TIMEOUT_MS);
  connection.takeMarker(key).then(
    (isLent) => {
      if (get(markerKeyAtom) === key) {
        set(markerKeyAtom, null);
      }
      if (!isLent) {
        end();
      }
    },
    (error: unknown) => {
      if (
        error instanceof SessionEndedError &&
        get(askedMarkerAtom) === asked
      ) {
        set(rejectionAtom, SESSION_ENDED);
      }
      end();
    },
  );
});

/** Whether the latest from the table, or from your wallet with no seat, has you out of credits to bet. */
export const isLatestBrokeAtom = atom((get) => {
  const view = get(get(gameAtom).latestView);
  const balanceCents =
    get(latestBalanceCentsAtom) ?? get(latestWalletAtom)?.balanceCents;
  return (
    view === null ||
    balanceCents === undefined ||
    isBroke(balanceCents, view.rules)
  );
});

/** Hears the wallet's yes or no, however late, or why there's none: a failure, an ended session or ANSWER_TIMEOUT_MS gone by. */
function hearAnswer(
  answer: Promise<boolean>,
  onAnswer: (wentThrough: boolean) => void,
  onNone: (status: "unanswered" | "sessionEnded") => void,
): void {
  const timer = setTimeout(() => onNone("unanswered"), ANSWER_TIMEOUT_MS);
  answer.then(
    (wentThrough) => {
      clearTimeout(timer);
      onAnswer(wentThrough);
    },
    (error: unknown) => {
      clearTimeout(timer);
      onNone(
        error instanceof SessionEndedError ? "sessionEnded" : "unanswered",
      );
    },
  );
}

/** The latest try at a repayment or a bankruptcy, so one that fails late can't end the next. */
const walletAttemptAtom = atom<symbol | null>(null);

const debtDialogShownAtom = atom(false);

/** Whether what you owe is open. Opening it takes down an old refusal. */
export const debtDialogAtom = atom(
  (get) => get(debtDialogShownAtom),
  (get, set, isOpen: boolean) => {
    if (isOpen && get(repaymentAtom)?.status === "refused") {
      set(repaymentAtom, null);
    }
    set(debtDialogShownAtom, isOpen);
  },
);

/** Ends a repayment with the wallet's answer, however late. One that's over already changes nothing. */
export const endRepaymentAtom = atom(
  null,
  (get, set, key: string, wentThrough: boolean) => {
    const repayment = get(repaymentAtom);
    if (repayment?.key !== key || repayment.status === "refused") {
      return;
    }
    if (wentThrough) {
      set(repaymentAtom, null);
      set(debtDialogAtom, false);
    } else {
      set(repaymentAtom, { ...repayment, status: "refused" });
    }
  },
);

/** Pays back this much, or tries the one that got no yes or no again as it was. */
export const payDebtAtom = atom(null, (get, set, amountCents: number) => {
  const connection = get(connectionAtom);
  const wallet = get(walletAtom);
  if (connection === null || wallet === null || !get(canSendAtom)) {
    return;
  }
  const last = get(repaymentAtom);
  const isRetry =
    last?.status === "unanswered" || last?.status === "sessionEnded";
  if (!isRetry && amountCents > get(repayableCentsAtom)) {
    return;
  }
  const repayment = isRetry
    ? last
    : {
        amountCents,
        key: crypto.randomUUID(),
        debtCents: wallet.debtCents,
      };
  const { key } = repayment;
  set(lostSeatAtom, null);
  const attempt = Symbol("repayment");
  set(walletAttemptAtom, attempt);
  set(repaymentAtom, { ...repayment, status: "sent" });
  const giveUp = (status: "unanswered" | "sessionEnded") => {
    const current = get(repaymentAtom);
    if (current?.status === "sent" && get(walletAttemptAtom) === attempt) {
      set(repaymentAtom, { ...current, status });
    }
  };
  hearAnswer(
    connection.repayDebt(repayment.amountCents, key),
    (wentThrough) => set(endRepaymentAtom, key, wentThrough),
    giveUp,
  );
});

const bankruptcyAskedAtom = atom(false);

/** Whether you're being asked if you want to declare bankruptcy. Asking takes down an old refusal. */
export const bankruptcyQuestionAtom = atom(
  (get) => get(bankruptcyAskedAtom),
  (get, set, isAsked: boolean) => {
    if (isAsked && get(bankruptcyStatusAtom) === "refused") {
      set(bankruptcyStatusAtom, null);
    }
    set(bankruptcyAskedAtom, isAsked);
  },
);

/** Ends a bankruptcy with the wallet's answer, however late. */
export const endBankruptcyAtom = atom(
  null,
  (get, set, wentThrough: boolean) => {
    const status = get(bankruptcyStatusAtom);
    if (status === null || status === "refused") {
      return;
    }
    set(bankruptcyStatusAtom, wentThrough ? null : "refused");
    if (wentThrough) {
      set(bankruptcyQuestionAtom, false);
    }
  },
);

/** Declares bankruptcy. It works once a day, so trying again is safe. */
export const declareBankruptcyAtom = atom(null, (get, set) => {
  const connection = get(connectionAtom);
  if (
    connection === null ||
    !get(canSendAtom) ||
    !get(canDeclareBankruptcyAtom)
  ) {
    return;
  }
  set(lostSeatAtom, null);
  const attempt = Symbol("bankruptcy");
  set(walletAttemptAtom, attempt);
  set(bankruptcyStatusAtom, "sent");
  hearAnswer(
    connection.declareBankruptcy(),
    (wentThrough) => set(endBankruptcyAtom, wentThrough),
    (status) => {
      if (
        get(bankruptcyStatusAtom) === "sent" &&
        get(walletAttemptAtom) === attempt
      ) {
        set(bankruptcyStatusAtom, status);
      }
    },
  );
});

/**
 * Whether you're broke at the latest view, so a marker is offered. It waits
 * for everything that's happened to you to land, so the offer never shows
 * over a round still landing. A hand you left can still pay you, and your
 * money can be on its way back, so you're not broke until both are done.
 */
export const isBrokeAtom = atom((get) => {
  const latest = get(get(gameAtom).latestView);
  if (latest === null || !get(caughtUpAtom)) {
    return false;
  }
  if (get(heldSeatAtom) !== null) {
    return get(get(gameAtom).isSeatBroke);
  }
  const wallet = get(usableWalletAtom);
  return (
    wallet !== null &&
    get(leftSeatAtom) === null &&
    isBroke(wallet.balanceCents, latest.rules)
  );
});

/** Whether you can take a marker now. */
export const canTakeMarkerAtom = atom(
  (get) => get(isBrokeAtom) && get(canSendAtom),
);

/** What bankruptcy is to you while you're broke: yours to declare, yours once you leave your seat, or none, with no debt to clear or today's used. */
export type BankruptcyOffer = "open" | "afterLeaving" | "none";

export const bankruptcyOfferAtom = atom((get): BankruptcyOffer => {
  const wallet = get(walletAtom);
  if (wallet === null || wallet.isBankruptToday || wallet.debtCents === 0) {
    return "none";
  }
  return get(heldSeatAtom) === null ? "open" : "afterLeaving";
});

/** Whether you can declare bankruptcy, which is all that keeps its question open. */
export const canDeclareBankruptcyAtom = atom(
  (get) => get(isBrokeAtom) && get(bankruptcyOfferAtom) === "open",
);

/**
 * The most debt you can pay back, in whole credits: what your wallet covers.
 * None while you're seated, with your whole wallet at the table, or while
 * your money is on its way back from it.
 */
export const repayableCentsAtom = atom((get) => {
  const wallet = get(usableWalletAtom);
  if (wallet === null || get(heldSeatAtom) !== null) {
    return 0;
  }
  const cents = Math.min(wallet.balanceCents, wallet.debtCents);
  return cents - (cents % CENTS_PER_CREDIT);
});
