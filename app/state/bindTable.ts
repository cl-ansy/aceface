import type { Store } from "jotai";

import type { HostRefusal } from "@aceface/engine";

import { isStopped } from "@/connection/TableConnection";
import type {
  GameTypes,
  ServerMessage,
  TableConnection,
  TableMessage,
} from "@/connection/TableConnection";
import type {
  DisplayedListener,
  LandedEvent,
} from "@/scene/common/timeline/playback";
import {
  bankruptcyQuestionAtom,
  canDeclareBankruptcyAtom,
  debtDialogAtom,
  endBankruptcyAtom,
  endRepaymentAtom,
  isLatestBrokeAtom,
} from "@/state/debt";
import { caughtUpAtom, gameAtom, heldSeatAtom } from "@/state/game";
import type { AnyGame, GameAtoms, GameView, PublicViewOf } from "@/state/games";
import { createLinkNotice } from "@/state/linkNotice";
import { forgetSeatAtom, seatTableAtom } from "@/state/lobby";
import { createRepeatTracker } from "@/state/repeats";
import { createSeatHistory, heldSeat } from "@/state/seatHistory";
import type { HandsLeft, SeatHistory } from "@/state/seatHistory";
import {
  ANSWER_TIMEOUT_MS,
  askedMarkerAtom,
  bankruptcyStatusAtom,
  isWalletBusyAtom,
  markerKeyAtom,
  REJECTION_MS,
  rejectionAtom,
  repaymentAtom,
  sentMessageAtom,
} from "@/state/sending";
import type { Rejection, SentMessage } from "@/state/sending";
import {
  isAwaitingMoneyAtom,
  SWITCH_TIMEOUT_MS,
  switchRefusalAtom,
  tableSwitchAtom,
} from "@/state/switching";
import {
  awaitedSeqAtom,
  connectionAtom,
  connectionStatusAtom,
  currentTableAtom,
  leftSeatAtom,
  linkNoticeAtom,
  lostSeatAtom,
  NO_SEAT_NAMES,
  roundOpenAtom,
  seatNamesAtom,
  stoppedStatusAtom,
} from "@/state/table";
import {
  balanceCentsAtom,
  isWalletHeldAtom,
  latestWalletAtom,
  walletAtom,
} from "@/state/wallet";

/** What the binding uses of a game's timeline. */
export type TableTimeline<Game extends GameTypes> = {
  receive(message: TableMessage<Game>, now: number, clockNow: number): void;
  subscribe(
    listener: DisplayedListener<PublicViewOf<Game["view"]>, Game["event"]>,
  ): () => void;
};

/** A game's own part of one connection. */
export type GameSession<Game extends GameTypes> = {
  /** Takes each message but a repeat's refusal, before anything else changes. */
  received(message: ServerMessage<Game>): void;
  /** Takes what the scene has finished showing, once the shared atoms have it. */
  landed(
    view: PublicViewOf<Game["view"]>,
    landed: ReadonlyArray<
      LandedEvent<PublicViewOf<Game["view"]>, Game["event"]>
    >,
  ): void;
  /** Takes a refusal once it has settled what you sent, and says whether the game has dealt with it, so the screen says nothing. */
  refused?(
    reason: Game["reason"] | HostRefusal,
    sent: SentMessage<Game> | null,
  ): boolean;
  /** What you sent has had no answer in time. */
  gaveUp(): void;
  stop(): void;
};

/** What a game answers for `bindTable`. The functions are methods, so one game's binding stands in for any game's. */
export type GameBinding<Game extends GameTypes> = {
  /** What `gameAtom` holds from the time the game is bound. */
  readonly atoms: GameAtoms<Game["view"]>;
  setLatestView(store: Store, view: Game["view"]): void;
  setDisplayedView(store: Store, view: PublicViewOf<Game["view"]>): void;
  /** Puts back the game's own atoms that belong to one connection, both views included. */
  reset(store: Store): void;
  /** When the table starts taking actions on the round, or null when it already does. */
  opensAt(view: Game["view"]): number | null;
  /** Whether a message settles what you sent. */
  isAnswered(sent: SentMessage<Game>, message: ServerMessage<Game>): boolean;
  /** The seq of the last event your controls wait to see land, or null when none does. */
  lastAwaitedSeq(
    events: ReadonlyArray<Game["event"]>,
    yourSeats: ReadonlyArray<Game["seat"]>,
  ): number | null;
  /** The seat an event took from its player for not betting, with what they had there, or null. */
  releasedSeat(event: Game["event"]): {
    readonly seat: Game["seat"];
    readonly balanceCents: number;
  } | null;
  /** What comes back to a player who leaves this seat with a bet that hasn't locked, as far as the scene has shown it. */
  unlockedBetCents(
    latest: Game["view"],
    displayed: PublicViewOf<Game["view"]> | null,
    seat: Game["seat"],
  ): number;
  /** Left out when nobody can leave a hand behind. */
  readonly handsLeft?: HandsLeft<Game>;
  start(store: Store, seatHistory: SeatHistory<Game>): GameSession<Game>;
};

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

/**
 * Puts back everything that belongs to one connection, whatever the game.
 * `announcementAtom` isn't here, since its ids go on counting, and neither is
 * `currentTableAtom`, which is set as a table is opened. `walletAttemptAtom` is
 * left out too, since an old symbol can't match a new try.
 */
function resetSharedState(store: Store): void {
  store.set(connectionAtom, null);
  store.set(connectionStatusAtom, "connecting");
  store.set(stoppedStatusAtom, null);
  store.set(linkNoticeAtom, null);
  store.set(seatNamesAtom, NO_SEAT_NAMES);
  store.set(roundOpenAtom, true);
  store.set(awaitedSeqAtom, null);
  store.set(lostSeatAtom, null);
  store.set(leftSeatAtom, null);
  store.set(latestWalletAtom, null);
  store.set(walletAtom, null);
  store.set(isWalletHeldAtom, false);
  store.set(sentMessageAtom, null);
  store.set(askedMarkerAtom, null);
  store.set(markerKeyAtom, null);
  store.set(rejectionAtom, null);
  store.set(repaymentAtom, null);
  store.set(debtDialogAtom, false);
  store.set(bankruptcyStatusAtom, null);
  store.set(bankruptcyQuestionAtom, false);
  store.set(tableSwitchAtom, null);
  store.set(switchRefusalAtom, null);
}

/** Binds a table's connection and its timeline to the store, for the game played there. */
export function bindTable(
  store: Store,
  connection: TableConnection<AnyGame>,
  timeline: TableTimeline<AnyGame>,
  game: GameBinding<AnyGame>,
): () => void {
  const reset = () => {
    resetSharedState(store);
    game.reset(store);
  };
  store.set(gameAtom, game.atoms);
  reset();
  store.set(connectionAtom, connection);
  const seatHistory = createSeatHistory(game.handsLeft);
  const session = game.start(store, seatHistory);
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
    const displayedSeq = store.get(game.atoms.displayedView)?.seq ?? 0;
    if (
      wallet !== null &&
      store.get(caughtUpAtom) &&
      displayedSeq >= walletSeq
    ) {
      store.set(walletAtom, wallet);
      store.set(isWalletHeldAtom, false);
      const target = store.get(tableSwitchAtom);
      if (target?.status === "leaving" && store.get(heldSeatAtom) === null) {
        store.set(tableSwitchAtom, { ...target, status: "going" });
      }
    }
  };
  const stopDisplaying = timeline.subscribe((view, landed) => {
    game.setDisplayedView(store, view);
    showWalletOnceCaughtUp();
    for (const { event } of landed) {
      const released = game.releasedSeat(event);
      if (
        released !== null &&
        released.seat === seatHistory.seatAt(event.seq)
      ) {
        store.set(lostSeatAtom, { balanceCents: released.balanceCents });
      }
    }
    store.set(leftSeatAtom, seatHistory.leftSeatAt(view.seq));
    session.landed(view, landed);
  });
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
  const stopShowingRefusals = store.sub(switchRefusalAtom, () => {
    const refusal = store.get(switchRefusalAtom);
    if (refusal !== null) {
      // Cleared, so the next one shows even when it's for the same reason.
      store.set(switchRefusalAtom, null);
      showRejection(refusal, null);
    }
  });
  // Whether a seat that's gone after a reconnect could be your own doing: a
  // leave whose answer was lost, however long ago, or another tab.
  let mayHaveLeft = false;
  const repeatTracker = createRepeatTracker((sent, message) =>
    game.isAnswered(sent, message),
  );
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
      session.gaveUp();
      failSwitch();
      // With the link down, the corner already says why.
      if (store.get(connectionStatusAtom) === "online") {
        showRejection("noAnswer", sent);
      }
    }, ANSWER_TIMEOUT_MS);
  });
  const opening = createOpeningTimer(store);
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
      store.set(markerKeyAtom, null);
    }
  };
  const unsubscribe = connection.subscribe((message) => {
    const sent = store.get(sentMessageAtom);
    if (repeatTracker.isRepeatRefused(message, sent)) {
      return;
    }
    session.received(message);
    if (sent !== null && game.isAnswered(sent, message)) {
      store.set(sentMessageAtom, null);
    }
    const unanswered = store.get(rejectionAtom);
    if (
      unanswered?.reason === "noAnswer" &&
      unanswered.sent !== null &&
      game.isAnswered(unanswered.sent, message)
    ) {
      clearRejection();
    }
    if (message.kind === "rejected") {
      if (sent?.kind === "act" && sent.action.type === "leave") {
        mayHaveLeft = false;
        failSwitch();
      }
      if (session.refused?.(message.reason, sent) !== true) {
        showRejection(message.reason, sent);
      }
      return;
    }
    opening.follow(game.opensAt(message.view) ?? 0);
    const displayed = store.get(game.atoms.displayedView);
    const shownCents = store.get(balanceCentsAtom);
    const viewBefore = store.get(game.atoms.latestView);
    const seatBefore = heldSeat(viewBefore);
    const seatAfter = heldSeat(message.view);
    game.setLatestView(store, message.view);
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
      const seatsBefore: GameView["seats"] = viewBefore?.seats ?? {};
      const lost = seatBefore === null ? null : seatsBefore[seatBefore];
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
    } else {
      const yourSeats = [
        seatBefore,
        seatAfter,
        seatHistory.seatAt(message.view.seq),
      ].filter((seat) => seat !== null);
      const awaitedSeq = game.lastAwaitedSeq(message.events, yourSeats);
      if (awaitedSeq !== null) {
        store.set(awaitedSeqAtom, awaitedSeq);
      }
    }
    if (viewBefore !== null && seatBefore !== null && seatAfter === null) {
      // The wallet last reported was empty, so what your seat showed stays up
      // until your money is back. A bet that hadn't locked comes back too.
      const returnedCents = game.unlockedBetCents(
        viewBefore,
        displayed,
        seatBefore,
      );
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
    timeline.receive(
      message,
      performance.now(),
      Date.now() - (message.aheadMs ?? 0),
    );
  });
  const unsubscribeWallet = connection.subscribeWallet((wallet) => {
    store.set(seatTableAtom, wallet.tableId);
    store.set(latestWalletAtom, wallet);
    // The answer to your own request doesn't wait for other seats' chips, or
    // you could pay the debt it still shows a second time.
    walletSeq =
      store.get(isWalletBusyAtom) || store.get(askedMarkerAtom) !== null
        ? 0
        : (store.get(game.atoms.latestView)?.seq ?? 0);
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
  const linkNotice = createLinkNotice(store, linkNoticeAtom);
  const unsubscribeStatus = connection.subscribeStatus((status) => {
    store.set(connectionStatusAtom, status);
    if (status !== "online") {
      failSwitch();
    }
    if (status === "online") {
      linkNotice.hide();
      store.set(stoppedStatusAtom, null);
    } else if (isStopped(status)) {
      linkNotice.hide();
      clearRejection();
      mayHaveLeft ||= status === "openedElsewhere";
      store.set(stoppedStatusAtom, status);
      store.set(bankruptcyQuestionAtom, false);
      if (status === "tableFull" || status === "tableMissing") {
        store.set(forgetSeatAtom, store.get(currentTableAtom));
      }
    } else if (store.get(stoppedStatusAtom) === null) {
      // The bar says it's trying again after a stop.
      linkNotice.show(status);
    }
  });

  return () => {
    unsubscribe();
    unsubscribeWallet();
    unsubscribeNames();
    unsubscribeStatus();
    stopWaiting();
    stopTimingSwitch();
    stopShowingRefusals();
    session.stop();
    stopCheckingQuestion();
    stopDisplaying();
    clearTimeout(switchTimer);
    clearTimeout(answerTimer);
    opening.stop();
    clearRejection();
    linkNotice.hide();
    reset();
  };
}
