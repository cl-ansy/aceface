import type { Store } from "jotai";

import type { RoundSummary, ServerMessage } from "@aceface/engine/blackjack";
import {
  addSeatRound,
  addTableRound,
  NO_SEAT_STATS,
  NO_STRATEGY_STATS,
  NO_TABLE_STATS,
} from "@aceface/engine/blackjack";

import type {
  ConnectionStatus,
  TableConnection,
} from "@/connection/TableConnection";
import { tablePath } from "@/connection/tablePath";
import { announcement } from "@/scene/blackjack/announce";
import type { Countdown } from "@/scene/blackjack/countdown";
import { isSameSummary } from "@/scene/blackjack/roundSummary";
import type { Timeline } from "@/scene/blackjack/timeline/timeline";
import { wasAccepted } from "@/state/decisionAnswer";
import {
  countdownAtom,
  pendingDecisionAtom,
  secondsLeftAtom,
  TIME_WARNING_SECONDS,
  timeWarningAtom,
} from "@/state/play";
import { createRepeatTracker } from "@/state/repeats";
import { createSeatHistory, heldSeat } from "@/state/seatHistory";
import {
  ANSWER_TIMEOUT_MS,
  askedMarkerAtom,
  bankruptcyStatusAtom,
  isWalletBusyAtom,
  REJECTION_MS,
  rejectionAtom,
  repaymentAtom,
  sentMessageAtom,
} from "@/state/sending";
import type { Rejection } from "@/state/sending";
import {
  isAwaitingMoneyAtom,
  SWITCH_TIMEOUT_MS,
  tableSwitchAtom,
} from "@/state/switching";
import {
  announcementAtom,
  awaitedSeqAtom,
  caughtUpAtom,
  connectionAtom,
  connectionStatusAtom,
  displayedViewAtom,
  lastRoundSeatAtom,
  leftSeatAtom,
  LINK_NOTICE_DELAY_MS,
  linkNoticeAtom,
  lostSeatAtom,
  NO_SEAT_NAMES,
  roundOpenAtom,
  seatNamesAtom,
  seatStatsAtom,
  stoppedStatusAtom,
  strategyStatsAtom,
  tableStatsAtom,
  tableViewAtom,
  timelineAtom,
  youAtom,
} from "@/state/tableViews";
import type { StoppedStatus } from "@/state/tableViews";
import {
  balanceCentsAtom,
  isWalletHeldAtom,
  latestWalletAtom,
  walletAtom,
} from "@/state/wallet";
import {
  bankruptcyQuestionAtom,
  canDeclareBankruptcyAtom,
  debtDialogAtom,
  endBankruptcyAtom,
  endRepaymentAtom,
  isLatestBrokeAtom,
} from "@/state/walletRequests";
import { isAnswered, lastAwaitedSeq } from "@/state/yourEvents";
import type { SentMessage } from "@/state/yourEvents";

function isStopped(status: ConnectionStatus): status is StoppedStatus {
  return (
    status === "tableFull" ||
    status === "tableMissing" ||
    status === "openedElsewhere" ||
    status === "signInFailed" ||
    status === "signedOut"
  );
}

const MS_PER_SECOND = 1000;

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
 * `currentTableAtom`, which belongs to the page. `walletAttemptAtom` is left
 * out too, since an old symbol can't match a new try.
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
