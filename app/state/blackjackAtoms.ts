import { atom } from "jotai";
import type { Store } from "jotai";

import type {
  PlayerAction,
  PublicView,
  RoundSummary,
  SeatNumber,
  LegalAction,
  Phase,
  ClientCard,
  SeatStats,
  ServerMessage,
  ServerRejectReason,
  StrategyStats,
  TableStats,
  TableView,
  YourSeat,
} from "@aceface/engine/blackjack";
import {
  addDecision,
  addSeatRound,
  addTableRound,
  canTakeMarker,
  CENTS_PER_CREDIT,
  isBroke,
  NO_SEAT_STATS,
  NO_STRATEGY_STATS,
  NO_TABLE_STATS,
  SEAT_NUMBERS,
  sitRejection,
} from "@aceface/engine/blackjack";

import { SessionEndedError } from "@/connection/TableConnection";
import type {
  ConnectionStatus,
  SeatNames,
  TableConnection,
  Wallet,
} from "@/connection/TableConnection";
import { MAIN_TABLE, tablePath } from "@/connection/tablePath";
import { announcement } from "@/scene/blackjack/announce";
import { openCountdown } from "@/scene/blackjack/countdown";
import type { Countdown } from "@/scene/blackjack/countdown";
import { isSameSummary } from "@/scene/blackjack/roundSummary";
import type { Timeline } from "@/scene/blackjack/timeline/timeline";
import { wasAccepted } from "@/state/decisionAnswer";
import { createRepeatTracker } from "@/state/repeats";
import { createSeatHistory, heldSeat } from "@/state/seatHistory";
import { isAnswered, lastAwaitedSeq } from "@/state/yourEvents";
import type { SentMessage } from "@/state/yourEvents";

/** The table this page is for: `main` or a code. */
export const currentTableAtom = atom(MAIN_TABLE);

/** The latest view the table sent. */
export const tableViewAtom = atom<TableView | null>(null);

/**
 * The view as of the last event the scene has finished showing. The HUD
 * reads this, so nothing it says gets ahead of the cards.
 */
export const displayedViewAtom = atom<PublicView | null>(null);

const NO_SEAT_NAMES: SeatNames = new Map();

/** Who's in each seat, as the table last said. A seat just taken has no name for a moment. */
export const seatNamesAtom = atom(NO_SEAT_NAMES);

/**
 * Whether the round's `opensAt` has passed, so the table takes actions on
 * it. The scene can be ahead of it, as it is with reduced motion.
 */
export const roundOpenAtom = atom(true);

/** The last event your controls wait for, or null to wait for the latest view. */
const awaitedSeqAtom = atom<number | null>(null);

/**
 * Whether the scene shows everything that's happened to you. Other seats'
 * chips and cards can still be landing.
 */
const caughtUpAtom = atom((get) => {
  const latest = get(tableViewAtom);
  const displayed = get(displayedViewAtom);
  return (
    latest !== null &&
    displayed !== null &&
    displayed.seq >= (get(awaitedSeqAtom) ?? latest.seq)
  );
});

/** How your link to the table stands, as the connection last said. */
export const connectionStatusAtom = atom<ConnectionStatus>("connecting");

/** The statuses that stay until you ask to reconnect. */
export type StoppedStatus = Extract<
  ConnectionStatus,
  | "tableFull"
  | "tableMissing"
  | "openedElsewhere"
  | "signInFailed"
  | "signedOut"
>;

function isStopped(status: ConnectionStatus): status is StoppedStatus {
  return (
    status === "tableFull" ||
    status === "tableMissing" ||
    status === "openedElsewhere" ||
    status === "signInFailed" ||
    status === "signedOut"
  );
}

/** Why you're not at the table, held while you try again, or null. */
export const stoppedStatusAtom = atom<StoppedStatus | null>(null);

/** How long you can be without a link before the screen says so. */
export const LINK_NOTICE_DELAY_MS = 1500;

/** What the screen says about a link that's been missing for LINK_NOTICE_DELAY_MS. */
export type LinkNotice = Extract<
  ConnectionStatus,
  "connecting" | "reconnecting"
>;

export const linkNoticeAtom = atom<LinkNotice | null>(null);

/** What the table hasn't answered yet. */
export const sentMessageAtom = atom<SentMessage | null>(null);

/** Whether a repayment or a bankruptcy is waiting for its answer. */
const isWalletBusyAtom = atom(
  (get) =>
    get(repaymentAtom)?.status === "sent" ||
    get(bankruptcyStatusAtom) === "sent",
);

/** The marker you've asked for, until its credits are here or there won't be any. */
const askedMarkerAtom = atom<symbol | null>(null);

/** How long to wait for an answer before you can try again. */
export const ANSWER_TIMEOUT_MS = 10_000;

/** Whether everything you've sent has been answered. */
const isAnsweredAtom = atom(
  (get) =>
    get(sentMessageAtom) === null &&
    !get(isWalletBusyAtom) &&
    get(askedMarkerAtom) === null,
);

/**
 * Whether the table would hear you: the link is up, and the last thing you
 * sent has been answered, so a second click can't act on what the first led
 * to, or sit you down while your wallet is changing.
 */
export const canSendAtom = atom(
  (get) => get(connectionStatusAtom) === "online" && get(isAnsweredAtom),
);

/**
 * What the status region says about the events that last landed. Each has
 * its own id, so a line that repeats the one before is still read out.
 */
export type Announcement = { readonly id: number; readonly text: string };

export const announcementAtom = atom<Announcement | null>(null);

/** How long the bottom bar says why the table refused an action. */
export const REJECTION_MS = 4000;

/**
 * Why the table last refused your action, null once it's been up for
 * REJECTION_MS or you act again. A repeat takes the next id, so it's read
 * out again. An ended session stays up until you act.
 */
export type Rejection = {
  readonly id: number;
  /** `noAnswer` when the table never said, so what you sent may have gone through. `sessionEnded` when the server didn't know who asked for a marker. `switchFailed` when your money didn't come back in time to go to another table. */
  readonly reason:
    ServerRejectReason | "noAnswer" | "sessionEnded" | "switchFailed";
  /** What you'd sent, or null when nothing was waiting on an answer. */
  readonly sent: SentMessage | null;
};

export const rejectionAtom = atom<Rejection | null>(null);

/** The table's refusals count from 1. */
const SESSION_ENDED: Rejection = { id: 0, reason: "sessionEnded", sent: null };

/** The seat the table took from you for not betting, with what you had there. It's up until you act or sit again. */
export const lostSeatAtom = atom<{ readonly balanceCents: number } | null>(
  null,
);

const connectionAtom = atom<TableConnection | null>(null);

/** What plays the table's events in the scene, or null while no connection is bound. */
export const timelineAtom = atom<Timeline | null>(null);

/** Your decisions against basic strategy since the connection was bound. */
export const strategyStatsAtom = atom<StrategyStats>(NO_STRATEGY_STATS);

/**
 * The first action you sent for the decision you're on, with the stats it
 * makes once the table takes it. The table can refuse it, or never answer.
 */
const pendingDecisionAtom = atom<{
  readonly action: PlayerAction;
  readonly seat: SeatNumber;
  readonly stats: StrategyStats;
} | null>(null);

export const sendIntentAtom = atom(null, (get, set, action: PlayerAction) => {
  const view = get(tableViewAtom);
  const you = get(youAtom);
  if (you === null || !get(canSendAtom)) {
    return;
  }
  const { seat } = you;
  const actions = get(legalActionsAtom);
  if (view && actions !== null && get(pendingDecisionAtom) === null) {
    const before = get(strategyStatsAtom);
    const stats = addDecision(before, view, seat, actions, action);
    if (stats !== before) {
      set(pendingDecisionAtom, { action, seat, stats });
    }
  }
  set(rejectionAtom, null);
  set(sentMessageAtom, { kind: "act", seat, action });
  get(connectionAtom)?.send(seat, action);
});

/** Whether a seat has a bet placed, or a hand in the round that hasn't settled. */
function hasSeatBetOut(view: PublicView | null, seat: SeatNumber): boolean {
  if (view === null) {
    return false;
  }
  if ((view.seats[seat]?.betCents ?? null) !== null) {
    return true;
  }
  const { round } = view;
  // A departed seat's hands belong to the player who left it.
  return (
    round !== null &&
    !round.departedSeats.includes(seat) &&
    round.hands.some((hand) => hand.seat === seat && hand.settlement === null)
  );
}

/**
 * Whether you have a bet on the table, or still have one on screen. The table
 * settles every hand before the dealer's peek plays when they have blackjack,
 * so the latest view alone would give it away.
 */
export const hasBetOutAtom = atom((get) => {
  const seat = get(youAtom)?.seat;
  return (
    seat !== undefined &&
    (hasSeatBetOut(get(tableViewAtom), seat) ||
      hasSeatBetOut(get(displayedViewAtom), seat))
  );
});

/** Sits you down with your whole balance. */
export const sitAtom = atom(null, (get, set, seat: SeatNumber) => {
  if (!get(canSendAtom) || !get(openSeatsAtom).includes(seat)) {
    return;
  }
  set(rejectionAtom, null);
  set(lostSeatAtom, null);
  set(sentMessageAtom, { kind: "sit" });
  get(connectionAtom)?.sit(seat);
});

/** Tries again after a status that waits for you to. */
export const reconnectAtom = atom(null, (get) => {
  get(connectionAtom)?.reconnect();
});

/**
 * The seat you left mid-round, until that round is over on screen. A screen
 * reader still hears how its hands turn out, and you can't sit until then.
 */
export const leftSeatAtom = atom<SeatNumber | null>(null);

/** Your wallet as the connection last said, null until it first says. */
const latestWalletAtom = atom<Wallet | null>(null);

/**
 * Your wallet as the scene shows it. A change waits until everything that's
 * happened to you has landed, so a marker's debt shows when its chips land,
 * and a hand you left shows in your balance once it's settled on the felt.
 */
export const walletAtom = atom<Wallet | null>(null);

/** Whether your wallet's balance is still missing money from the table: what your seat held as you left, or what a hand you left paid. */
const isWalletHeldAtom = atom(false);

/** Whether your wallet as shown is what it holds, so you can sit with it or be broke. */
export const isWalletKnownAtom = atom(
  (get) => get(walletAtom) !== null && !get(isWalletHeldAtom),
);

/**
 * The other table that has your money, or null. No table seats you, lends to
 * you or lets you pay back until you've left that one.
 */
export const moneyElsewhereAtom = atom((get) => {
  const tableId = get(walletAtom)?.tableId ?? null;
  return get(youAtom) === null && tableId !== get(currentTableAtom)
    ? tableId
    : null;
});

/** Your wallet while its money is yours to spend here, or null. */
const usableWalletAtom = atom((get) =>
  get(isWalletKnownAtom) && get(moneyElsewhereAtom) === null
    ? get(walletAtom)
    : null,
);

/**
 * The seat you held in the round that's last landed, so the hands lying there
 * are yours. Null when you had none.
 */
const lastRoundSeatAtom = atom<SeatNumber | null>(null);

/** What you owe in markers as the scene shows it. */
export const debtCentsAtom = atom((get) => get(walletAtom)?.debtCents ?? null);

export const takeMarkerAtom = atom(null, (get, set) => {
  const connection = get(connectionAtom);
  if (connection === null || !get(canTakeMarkerAtom)) {
    return;
  }
  const asked = Symbol("marker");
  const end = () => {
    if (get(askedMarkerAtom) === asked) {
      set(askedMarkerAtom, null);
    }
  };
  set(rejectionAtom, null);
  set(lostSeatAtom, null);
  set(askedMarkerAtom, asked);
  // A yes can come before the credits it's about, so it ends nothing. The
  // timer does if they never come.
  setTimeout(end, ANSWER_TIMEOUT_MS);
  connection.takeMarker().then(
    (isLent) => {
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
const isLatestBrokeAtom = atom((get) => {
  const view = get(tableViewAtom);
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

/** How a request to the wallet stands: `unanswered` can still go through, `sessionEnded` may have before the session ended, and `refused` is over and stays to say so. */
export type WalletRequestStatus =
  "sent" | "unanswered" | "sessionEnded" | "refused";

/** The latest try at a repayment or a bankruptcy, so one that fails late can't end the next. */
const walletAttemptAtom = atom<symbol | null>(null);

/** What you've asked to pay back, until the wallet says yes or no. */
export type Repayment = {
  readonly amountCents: number;
  /** Sent with every try, so the wallet pays it once however many arrive. */
  readonly key: string;
  /** What you owed before it. */
  readonly debtCents: number;
  readonly status: WalletRequestStatus;
};

export const repaymentAtom = atom<Repayment | null>(null);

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
const endRepaymentAtom = atom(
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

/** How the bankruptcy you've declared stands, or null. */
export const bankruptcyStatusAtom = atom<WalletRequestStatus | null>(null);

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
const endBankruptcyAtom = atom(null, (get, set, wentThrough: boolean) => {
  const status = get(bankruptcyStatusAtom);
  if (status === null || status === "refused") {
    return;
  }
  set(bankruptcyStatusAtom, wentThrough ? null : "refused");
  if (wentThrough) {
    set(bankruptcyQuestionAtom, false);
  }
});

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

/** Your seat's rounds since the connection was bound, each added as its end lands. */
export const seatStatsAtom = atom<SeatStats>(NO_SEAT_STATS);

/** The table's rounds since the connection was bound, each added as its end lands. */
export const tableStatsAtom = atom<TableStats>(NO_TABLE_STATS);

const MS_PER_SECOND = 1000;

/** When a screen reader hears that your time is running out. */
export const TIME_WARNING_SECONDS = 10;

/** The whole seconds left in the open window, counted while there's a countdown. */
export const secondsLeftAtom = atom<number | null>(null);

/** Said once in each window that's waiting for you, or null. */
export const timeWarningAtom = atom<{
  readonly timer: Countdown["timer"];
  readonly seconds: number;
} | null>(null);

function isSameCountdown(
  before: Countdown | null,
  after: Countdown | null,
): boolean {
  return (
    before?.at === after?.at &&
    before?.timer === after?.timer &&
    before?.isYours === after?.isYours
  );
}

/** The table you're on your way to while this one gives your money back, or that you couldn't leave for. */
export const tableSwitchAtom = atom<{
  readonly table: string;
  readonly status: "leaving" | "failed";
} | null>(null);

/**
 * Whether a hand keeps you from another table. A page that has stopped can't
 * play one, and its last view can say it has a bet out for good.
 */
export const isHandInTheWayAtom = atom(
  (get) => get(stoppedStatusAtom) === null && get(hasBetOutAtom),
);

/**
 * How long your money has to come back once your seat is left. It covers the
 * scene catching up too: your leave can start a full table's round that the
 * dealer's blackjack ends, and all of that lands before your wallet shows.
 */
export const SWITCH_TIMEOUT_MS = 20_000;

/** Whether a switch waits only for your money. A hand you left takes as long as its round. */
const isAwaitingMoneyAtom = atom(
  (get) =>
    get(tableSwitchAtom)?.status === "leaving" &&
    get(sentMessageAtom) === null &&
    get(leftSeatAtom) === null,
);

/** Whether you can go to another table now. */
export const canSwitchTableAtom = atom((get) => {
  if (get(stoppedStatusAtom) !== null) {
    return true;
  }
  if (get(tableSwitchAtom)?.status === "leaving") {
    return false;
  }
  if (get(youAtom) !== null) {
    return get(legalActionsAtom)?.includes("leave") === true;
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
    const isSeated = get(youAtom) !== null;
    if (isStopped || (!isSeated && !get(isWalletHeldAtom))) {
      location.assign(tablePath(table));
      return true;
    }
    set(rejectionAtom, null);
    set(tableSwitchAtom, { table, status: "leaving" });
    if (isSeated) {
      set(sendIntentAtom, { type: "leave" });
    }
    return true;
  },
);

function createOpeningTimer(store: Store): {
  readonly follow: (opensAt: number) => void;
  readonly stop: () => void;
} {
  let openingTimer: ReturnType<typeof setTimeout> | undefined;
  const follow = (opensAt: number) => {
    clearTimeout(openingTimer);
    const waitMs = opensAt - Date.now();
    store.set(roundOpenAtom, waitMs <= 0);
    if (waitMs > 0) {
      openingTimer = setTimeout(() => follow(opensAt), waitMs);
    }
  };
  return { follow, stop: () => clearTimeout(openingTimer) };
}

function countSecondsLeft(store: Store): () => void {
  let counted: Countdown | null = null;
  let countingTimer: ReturnType<typeof setTimeout> | undefined;
  let warnedAt: number | null = null;
  const count = ({ timer, at, lengthMs, isYours }: Countdown) => {
    const leftMs = Math.max(0, at - Date.now());
    const seconds = Math.ceil(Math.min(leftMs, lengthMs) / MS_PER_SECOND);
    store.set(secondsLeftAtom, seconds);
    if (
      isYours &&
      warnedAt !== at &&
      seconds > 0 &&
      seconds <= TIME_WARNING_SECONDS
    ) {
      warnedAt = at;
      store.set(timeWarningAtom, { timer, seconds });
    }
    if (seconds > 0) {
      countingTimer = setTimeout(
        () => count({ timer, at, lengthMs, isYours }),
        leftMs - (seconds - 1) * MS_PER_SECOND,
      );
    }
  };
  const followCountdown = () => {
    const countdown = store.get(countdownAtom);
    if (isSameCountdown(counted, countdown)) {
      return;
    }
    counted = countdown;
    clearTimeout(countingTimer);
    store.set(secondsLeftAtom, null);
    store.set(timeWarningAtom, null);
    if (countdown !== null) {
      count(countdown);
    }
  };
  const unsubscribe = store.sub(countdownAtom, followCountdown);
  return () => {
    unsubscribe();
    clearTimeout(countingTimer);
  };
}

/**
 * Puts back everything that belongs to one connection. `announcementAtom`
 * isn't here, since its ids go on counting, and neither is
 * `currentTableAtom`, which belongs to the page.
 */
function resetConnectionState(store: Store): void {
  store.set(connectionAtom, null);
  store.set(timelineAtom, null);
  store.set(connectionStatusAtom, "connecting");
  store.set(stoppedStatusAtom, null);
  store.set(linkNoticeAtom, null);
  store.set(tableViewAtom, null);
  store.set(displayedViewAtom, null);
  store.set(seatNamesAtom, NO_SEAT_NAMES);
  store.set(roundOpenAtom, true);
  store.set(awaitedSeqAtom, null);
  store.set(lostSeatAtom, null);
  store.set(leftSeatAtom, null);
  store.set(lastRoundSeatAtom, null);
  store.set(seatStatsAtom, NO_SEAT_STATS);
  store.set(tableStatsAtom, NO_TABLE_STATS);
  store.set(strategyStatsAtom, NO_STRATEGY_STATS);
  store.set(pendingDecisionAtom, null);
  store.set(latestWalletAtom, null);
  store.set(walletAtom, null);
  store.set(isWalletHeldAtom, false);
  store.set(sentMessageAtom, null);
  store.set(askedMarkerAtom, null);
  store.set(rejectionAtom, null);
  store.set(repaymentAtom, null);
  store.set(debtDialogAtom, false);
  store.set(bankruptcyStatusAtom, null);
  store.set(bankruptcyQuestionAtom, false);
  store.set(secondsLeftAtom, null);
  store.set(timeWarningAtom, null);
  store.set(tableSwitchAtom, null);
}

export function bindTableConnection(
  store: Store,
  connection: TableConnection,
  timeline: Timeline,
): () => void {
  resetConnectionState(store);
  store.set(connectionAtom, connection);
  store.set(timelineAtom, timeline);
  const seatHistory = createSeatHistory();
  // The last round the scene has shown, which it stops showing once cleared.
  let lastRoundShown: RoundSummary | null = null;
  // The last event the table had sent when the wallet was reported. A payout
  // is in the wallet before its hand has landed.
  let walletSeq = 0;
  const failSwitch = () => {
    store.set(
      tableSwitchAtom,
      (current) => current && { ...current, status: "failed" },
    );
  };
  let switchTimer: ReturnType<typeof setTimeout> | undefined;
  const stopTimingSwitch = store.sub(isAwaitingMoneyAtom, () => {
    clearTimeout(switchTimer);
    if (store.get(isAwaitingMoneyAtom)) {
      switchTimer = setTimeout(() => {
        failSwitch();
        showRejection("switchFailed", null);
      }, SWITCH_TIMEOUT_MS);
    }
  });
  const showWalletOnceCaughtUp = () => {
    const wallet = store.get(latestWalletAtom);
    const displayedSeq = store.get(displayedViewAtom)?.seq ?? 0;
    if (
      wallet !== null &&
      store.get(caughtUpAtom) &&
      displayedSeq >= walletSeq
    ) {
      store.set(walletAtom, wallet);
      store.set(isWalletHeldAtom, false);
      const target = store.get(tableSwitchAtom);
      if (target?.status === "leaving" && store.get(youAtom) === null) {
        // Cleared first, since the browser can bring this page back as it was.
        store.set(tableSwitchAtom, null);
        location.assign(tablePath(target.table));
      }
    }
  };
  const stopDisplaying = timeline.subscribe((view, landed) => {
    store.set(displayedViewAtom, view);
    if (view.lastRound !== null || view.round !== null) {
      lastRoundShown = view.lastRound;
    }
    showWalletOnceCaughtUp();
    for (const { event } of landed) {
      if (
        event.type === "seatReleased" &&
        event.seat === seatHistory.seatAt(event.seq)
      ) {
        store.set(lostSeatAtom, { balanceCents: event.balanceCents });
      }
      if (event.type !== "roundEnded") {
        continue;
      }
      const { summary, seq } = event;
      const seat = seatHistory.seatAt(seq);
      store.set(tableStatsAtom, (stats) => addTableRound(stats, summary));
      store.set(lastRoundSeatAtom, seat);
      if (seat !== null) {
        store.set(seatStatsAtom, (stats) => addSeatRound(stats, summary, seat));
      }
    }
    const text = announcement(landed, (seq) => seatHistory.seatAt(seq));
    store.set(leftSeatAtom, seatHistory.leftSeatAt(view.seq));
    if (text !== null) {
      // Counted from the store's last id, so a rebinding never reuses one.
      const id = (store.get(announcementAtom)?.id ?? 0) + 1;
      store.set(announcementAtom, { id, text });
    }
  });
  const settleDecision = (message: ServerMessage) => {
    const pending = store.get(pendingDecisionAtom);
    if (pending === null) {
      return;
    }
    const { action, seat, stats } = pending;
    const accepted =
      message.kind === "update" &&
      wasAccepted(action, seat, message.view, message.events);
    if (accepted === null) {
      return;
    }
    if (accepted) {
      store.set(strategyStatsAtom, stats);
    }
    store.set(pendingDecisionAtom, null);
  };
  let rejectionCount = 0;
  let rejectionTimer: ReturnType<typeof setTimeout> | undefined;
  const clearRejection = () => {
    clearTimeout(rejectionTimer);
    store.set(rejectionAtom, null);
  };
  const showRejection = (
    reason: Rejection["reason"],
    sent: SentMessage | null,
  ) => {
    rejectionCount += 1;
    const rejection = { id: rejectionCount, reason, sent };
    clearTimeout(rejectionTimer);
    store.set(rejectionAtom, rejection);
    rejectionTimer = setTimeout(() => {
      if (store.get(rejectionAtom) === rejection) {
        clearRejection();
      }
    }, REJECTION_MS);
  };
  // Whether a seat that's gone after a reconnect could be your own doing: a
  // leave whose answer was lost, however long ago, or another tab.
  let mayHaveLeft = false;
  const repeatTracker = createRepeatTracker();
  let answerTimer: ReturnType<typeof setTimeout> | undefined;
  const stopWaiting = store.sub(sentMessageAtom, () => {
    clearTimeout(answerTimer);
    const sent = store.get(sentMessageAtom);
    if (sent === null) {
      return;
    }
    if (sent.kind === "act" && sent.action.type === "leave") {
      mayHaveLeft = true;
    }
    answerTimer = setTimeout(() => {
      repeatTracker.gaveUpOn(sent);
      store.set(sentMessageAtom, null);
      store.set(pendingDecisionAtom, null);
      failSwitch();
      // With the link down, the corner already says why.
      if (store.get(connectionStatusAtom) === "online") {
        showRejection("noAnswer", sent);
      }
    }, ANSWER_TIMEOUT_MS);
  });
  const opening = createOpeningTimer(store);
  const stopCounting = countSecondsLeft(store);
  // Once whatever changed is all in, since a message is taken in one step at
  // a time.
  const stopCheckingQuestion = store.sub(canDeclareBankruptcyAtom, () =>
    queueMicrotask(() => {
      if (store.get(canDeclareBankruptcyAtom)) {
        return;
      }
      store.set(bankruptcyQuestionAtom, false);
      const status = store.get(bankruptcyStatusAtom);
      if (status === "unanswered" || status === "sessionEnded") {
        store.set(bankruptcyStatusAtom, null);
      }
    }),
  );
  const endMarkerOnceHere = () => {
    if (!store.get(isLatestBrokeAtom)) {
      store.set(askedMarkerAtom, null);
    }
  };
  const unsubscribe = connection.subscribe((message) => {
    const sent = store.get(sentMessageAtom);
    if (repeatTracker.isRepeatRefused(message, sent)) {
      return;
    }
    settleDecision(message);
    if (sent !== null && isAnswered(sent, message)) {
      store.set(sentMessageAtom, null);
    }
    const unanswered = store.get(rejectionAtom);
    if (
      unanswered?.reason === "noAnswer" &&
      unanswered.sent !== null &&
      isAnswered(unanswered.sent, message)
    ) {
      clearRejection();
    }
    if (message.kind === "rejected") {
      if (sent?.kind === "act" && sent.action.type === "leave") {
        mayHaveLeft = false;
        failSwitch();
      }
      showRejection(message.reason, sent);
      return;
    }
    opening.follow(message.view.round?.opensAt ?? 0);
    const displayed = store.get(displayedViewAtom);
    const shownCents = store.get(balanceCentsAtom);
    const viewBefore = store.get(tableViewAtom);
    const seatBefore = heldSeat(viewBefore);
    const seatAfter = heldSeat(message.view);
    store.set(tableViewAtom, message.view);
    // Or whoever has the seat next shows under the old name until the table
    // sends theirs. A snapshot doesn't say which seats changed hands offline.
    store.set(seatNamesAtom, (names) =>
      message.kind === "snapshot"
        ? NO_SEAT_NAMES
        : new Map([...names].filter(([seat]) => seat in message.view.seats)),
    );
    if (seatAfter !== null) {
      store.set(lostSeatAtom, null);
    }
    if (message.kind === "snapshot") {
      const lost = seatBefore === null ? null : viewBefore?.seats[seatBefore];
      if (lost && seatAfter === null && !mayHaveLeft) {
        store.set(lostSeatAtom, { balanceCents: lost.balanceCents });
      }
    }
    if (message.kind === "snapshot" || seatAfter === null) {
      mayHaveLeft = false;
    }
    const displayedSeq = displayed?.seq ?? 0;
    const wasHandOut = seatHistory.seatStillOut() !== null;
    seatHistory.follow(viewBefore, message, displayedSeq);
    if (wasHandOut && seatHistory.seatStillOut() === null) {
      // What the hand paid is still on its way to your wallet.
      store.set(latestWalletAtom, null);
      store.set(isWalletHeldAtom, true);
    }
    store.set(leftSeatAtom, seatHistory.leftSeatAt(displayedSeq));
    if (message.kind === "snapshot") {
      store.set(awaitedSeqAtom, message.view.seq);
      // A round that ended unseen is taken as your seat's. A view doesn't say
      // who sat there.
      if (!isSameSummary(lastRoundShown, message.view.lastRound)) {
        store.set(lastRoundSeatAtom, seatAfter);
      }
    } else {
      const yourSeats = [
        seatBefore,
        seatAfter,
        seatHistory.seatAt(message.view.seq),
      ].filter((seat) => seat !== null);
      const awaitedSeq = lastAwaitedSeq(message.events, yourSeats);
      if (awaitedSeq !== null) {
        store.set(awaitedSeqAtom, awaitedSeq);
      }
    }
    if (seatBefore !== null && seatAfter === null) {
      // The wallet last reported was empty, so what your seat showed stays up
      // until your money is back. A bet that hadn't locked comes back too.
      const returnedCents =
        viewBefore?.round === null
          ? (displayed?.seats[seatBefore]?.betCents ?? 0)
          : 0;
      store.set(latestWalletAtom, null);
      store.set(isWalletHeldAtom, true);
      if (shownCents !== null) {
        store.set(
          walletAtom,
          (wallet) =>
            wallet && { ...wallet, balanceCents: shownCents + returnedCents },
        );
      }
    }
    endMarkerOnceHere();
    timeline.receive(message, performance.now());
  });
  const unsubscribeWallet = connection.subscribeWallet((wallet) => {
    store.set(latestWalletAtom, wallet);
    // The answer to your own request doesn't wait for other seats' chips, or
    // you could pay the debt it still shows a second time.
    walletSeq =
      store.get(isWalletBusyAtom) || store.get(askedMarkerAtom) !== null
        ? 0
        : (store.get(tableViewAtom)?.seq ?? 0);
    showWalletOnceCaughtUp();
    endMarkerOnceHere();
    const repayment = store.get(repaymentAtom);
    // Nothing else brings the debt down while one is out, so it went through,
    // even if its own answer is lost.
    if (repayment !== null && wallet.debtCents < repayment.debtCents) {
      store.set(endRepaymentAtom, repayment.key, true);
    }
    if (wallet.debtCents === 0) {
      store.set(endBankruptcyAtom, true);
    }
  });
  const unsubscribeNames = connection.subscribeNames((names) =>
    store.set(seatNamesAtom, names),
  );
  let linkNoticeTimer: ReturnType<typeof setTimeout> | null = null;
  const hideLinkNotice = () => {
    if (linkNoticeTimer !== null) {
      clearTimeout(linkNoticeTimer);
      linkNoticeTimer = null;
    }
    store.set(linkNoticeAtom, null);
  };
  const unsubscribeStatus = connection.subscribeStatus((status) => {
    store.set(connectionStatusAtom, status);
    if (status !== "online") {
      failSwitch();
    }
    if (status === "online") {
      hideLinkNotice();
      store.set(stoppedStatusAtom, null);
    } else if (isStopped(status)) {
      hideLinkNotice();
      clearRejection();
      mayHaveLeft ||= status === "openedElsewhere";
      store.set(stoppedStatusAtom, status);
      store.set(bankruptcyQuestionAtom, false);
    } else if (store.get(stoppedStatusAtom) === null) {
      // Counted from the first moment without a link, however many tries it
      // takes. The bar says it's trying again after a stop.
      linkNoticeTimer ??= setTimeout(
        () => store.set(linkNoticeAtom, status),
        LINK_NOTICE_DELAY_MS,
      );
    }
  });

  return () => {
    unsubscribe();
    unsubscribeWallet();
    unsubscribeNames();
    unsubscribeStatus();
    stopWaiting();
    stopTimingSwitch();
    stopCounting();
    stopCheckingQuestion();
    stopDisplaying();
    clearTimeout(switchTimer);
    clearTimeout(answerTimer);
    opening.stop();
    clearRejection();
    hideLinkNotice();
    resetConnectionState(store);
  };
}

// Shared empties, so an atom with nothing to show keeps its value across
// updates and its components don't re-render.
const NO_CARDS: ReadonlyArray<ClientCard> = Object.freeze([]);
const NO_ACTIONS: ReadonlyArray<LegalAction> = Object.freeze([]);
const NO_SEATS: ReadonlyArray<YourSeat> = Object.freeze([]);
const NO_OPEN_SEATS: ReadonlyArray<SeatNumber> = Object.freeze([]);

/** This round's dealer cards, or the last round's until they're cleared. */
export const dealerCardsAtom = atom((get) => {
  const view = get(displayedViewAtom);
  return view && (view.round?.dealer ?? view.lastRound?.dealer ?? NO_CARDS);
});

/** The seats you hold, in seat order. */
export const yourSeatsAtom = atom(
  (get) => get(tableViewAtom)?.you?.seats ?? NO_SEATS,
);

/** The seats whose hands on the felt are yours. The last round's can be those of whoever sat there before you. */
export const yourHandSeatsAtom = atom((get): ReadonlyArray<SeatNumber> => {
  const held = get(yourSeatsAtom).map(({ seat }) => seat);
  return get(displayedViewAtom)?.round
    ? held
    : held.filter((seat) => seat === get(lastRoundSeatAtom));
});

/** The seat the controls act for: the only one you can hold until MAX_SEATS_PER_PLAYER goes up. */
export const youAtom = atom((get) => get(yourSeatsAtom)[0] ?? null);

/**
 * The seat you sit at: undefined until the table's first view, and null for
 * a spectator. A number, so it only notifies when you move seats.
 */
export const yourSeatAtom = atom((get) => {
  return get(tableViewAtom) === null ? undefined : (get(youAtom)?.seat ?? null);
});

/**
 * What the table offers you now, once everything that's happened to you has
 * landed and the round is open. It's what the bar shows, so it stays put
 * while the table can't hear you. The table lets you leave with a bet out, but
 * the game doesn't offer it.
 */
export const offeredActionsAtom = atom((get) => {
  const latest = get(tableViewAtom);
  if (latest === null) {
    return null;
  }
  if (!get(caughtUpAtom) || !get(roundOpenAtom)) {
    return NO_ACTIONS;
  }
  const actions = get(youAtom)?.actions ?? null;
  return actions !== null && get(hasBetOutAtom)
    ? actions.filter((action) => action !== "leave")
    : actions;
});

/**
 * The window open on screen, or null while there's nothing to count down: the
 * table has no time limits, the link is down, or the deal is still landing.
 * One that's waiting for you starts once your controls do.
 */
export const countdownAtom = atom((get): Countdown | null => {
  const view = get(displayedViewAtom);
  if (
    view === null ||
    get(connectionAtom)?.hasTimeLimits !== true ||
    get(connectionStatusAtom) !== "online" ||
    !get(roundOpenAtom)
  ) {
    return null;
  }
  const countdown = openCountdown(view, get(youAtom)?.seat ?? null);
  return countdown?.isYours === true && !get(caughtUpAtom) ? null : countdown;
});

/** What you can do now: what's offered, while the table can hear you. */
export const legalActionsAtom = atom((get) => {
  const offered = get(offeredActionsAtom);
  return offered === null || get(canSendAtom) ? offered : NO_ACTIONS;
});

/**
 * Whether a bet can go in: only once everything that's happened to you has
 * landed, so a bet still landing can't be placed again against a balance the
 * scene doesn't show yet. Other seats' bets can still be landing.
 */
export const canBetAtom = atom((get) => get(caughtUpAtom) && get(canSendAtom));

/** The phases in which a seat can bet. */
export const OPEN_FOR_BETS: ReadonlySet<Phase> = new Set([
  "waiting",
  "betting",
]);

/**
 * Whether you're placing a bet the table can take: betting is open on
 * screen, you have no bet in yet, and a bet can go in. Until your last one
 * has landed, the latest balance can already be down by it, so nothing
 * should be fitted to it.
 */
export const placingBetAtom = atom((get) => {
  const view = get(displayedViewAtom);
  const you = get(youAtom);
  return (
    view !== null &&
    you !== null &&
    OPEN_FOR_BETS.has(view.phase) &&
    (view.seats[you.seat]?.betCents ?? null) === null &&
    get(canBetAtom)
  );
});

/**
 * Your balance as the scene shows it, so it moves when a result lands: your
 * seat's, or your wallet's while the scene doesn't show you seated.
 */
export const balanceCentsAtom = atom((get) => {
  const view = get(displayedViewAtom);
  const you = get(youAtom);
  return (
    (you && view?.seats[you.seat]?.balanceCents) ??
    get(walletAtom)?.balanceCents ??
    null
  );
});

/** Your balance as the table holds it, for limits on what you can send. */
export const latestBalanceCentsAtom = atom((get) => {
  const view = get(tableViewAtom);
  const you = get(youAtom);
  return (you && view?.seats[you.seat]?.balanceCents) ?? null;
});

/**
 * Whether you're broke at the latest view, so a marker is offered. It waits
 * for everything that's happened to you to land, so the offer never shows
 * over a round still landing. A hand you left can still pay you, and your
 * money can be on its way back, so you're not broke until both are done.
 */
export const isBrokeAtom = atom((get) => {
  const latest = get(tableViewAtom);
  const you = get(youAtom);
  if (latest === null || !get(caughtUpAtom)) {
    return false;
  }
  if (you !== null) {
    return canTakeMarker(latest, you.seat);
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
  return get(youAtom) === null ? "open" : "afterLeaving";
});

/** Whether you can declare bankruptcy, which is all that keeps its question open. */
const canDeclareBankruptcyAtom = atom(
  (get) => get(isBrokeAtom) && get(bankruptcyOfferAtom) === "open",
);

/**
 * The most debt you can pay back, in whole credits: what your wallet covers.
 * None while you're seated, with your whole wallet at the table, or while
 * your money is on its way back from it.
 */
export const repayableCentsAtom = atom((get) => {
  const wallet = get(usableWalletAtom);
  if (wallet === null || get(youAtom) !== null) {
    return 0;
  }
  const cents = Math.min(wallet.balanceCents, wallet.debtCents);
  return cents - (cents % CENTS_PER_CREDIT);
});

/**
 * The seats you could sit in, by the latest view and the scene's both, so a
 * box with someone's chips still leaving it isn't one. There are none until
 * a hand you left is over, as the table won't seat you before then.
 */
export const openSeatsAtom = atom((get) => {
  const latest = get(tableViewAtom);
  const displayed = get(displayedViewAtom);
  const wallet = get(usableWalletAtom);
  if (
    latest === null ||
    displayed === null ||
    wallet === null ||
    get(leftSeatAtom) !== null ||
    !get(caughtUpAtom)
  ) {
    return NO_OPEN_SEATS;
  }
  const held = get(yourSeatsAtom).map(({ seat }) => seat);
  return sitRejection(latest.rules, held, wallet.balanceCents) === null
    ? SEAT_NUMBERS.filter(
        (seat) =>
          latest.seats[seat] === undefined &&
          displayed.seats[seat] === undefined,
      )
    : NO_OPEN_SEATS;
});
