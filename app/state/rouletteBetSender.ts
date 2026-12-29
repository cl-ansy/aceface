import type { Store } from "jotai";

import type { Bets, ClientEvent, PlayerAction } from "@aceface/engine/roulette";

import type { ServerMessage } from "@/connection/roulette";
import {
  betHistoryAtom,
  canSendReadyAtom,
  displayedBetsAtom,
  draftBetsAtom,
  isBettingOpenAtom,
  isDraftLateAtom,
  isLayoutUnsentAtom,
  isSameBets,
  tableBetsAtom,
  wantsLeaveAtom,
  wantsSpinAtom,
} from "@/state/rouletteBets";
import { spinSeqAtom } from "@/state/rouletteAtoms";
import {
  canSendAtom,
  REJECTION_MS,
  sendActionAtom,
  sentMessageAtom,
} from "@/state/sending";
import { leaveForLobbyAtom } from "@/state/switching";

/** The least time between two layouts, so quick taps go together. */
export const LAYOUT_INTERVAL_MS = 700;

/** The table closes a socket that sends over 20 messages in this long. */
export const BUDGET_WINDOW_MS = 10_000;
/** What bets and spins may send in that time, which leaves room for a sit, a leave and a slow network. */
export const MESSAGE_BUDGET = 16;
/** What layouts leave of it, so a spin and the layout it takes along seldom wait. */
const SPIN_RESERVE = 2;

/** Sends the layout you build, a spin and a leave, and drops them when the table can't take them. */
export type BetSender = {
  /** Takes each message before the latest view has it. */
  received(message: ServerMessage): void;
  landed(events: ReadonlyArray<ClientEvent>): void;
  gaveUp(): void;
  stop(): void;
};

export function createBetSender(store: Store): BetSender {
  let sentAt: ReadonlyArray<number> = [];
  let lateTimer: ReturnType<typeof setTimeout> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isFollowing = false;
  let isStopped = false;

  /** Leaves this on the felt, or what the scene shows of the table's bets. */
  function dropBets(bets: Bets | null): void {
    store.set(draftBetsAtom, bets);
    store.set(betHistoryAtom, []);
    store.set(wantsSpinAtom, false);
  }

  /** Forgets a Leave that hasn't gone too. */
  function dropFor(bets: Bets | null): void {
    dropBets(bets);
    store.set(wantsLeaveAtom, false);
  }

  const drop = (): void => dropFor(null);

  function forgetShownDraft(): void {
    const draft = store.get(draftBetsAtom);
    if (
      draft !== null &&
      store.get(sentMessageAtom) === null &&
      isSameBets(draft, store.get(tableBetsAtom)) &&
      isSameBets(draft, store.get(displayedBetsAtom))
    ) {
      store.set(draftBetsAtom, null);
    }
  }

  function send(action: PlayerAction): void {
    sentAt = [...sentAt, performance.now()].slice(-MESSAGE_BUDGET);
    store.set(sendActionAtom, action);
  }

  /** How long until this many messages or fewer, the next one among them, have gone in the window. */
  function budgetWaitMs(limit: number): number {
    const oldest = sentAt.at(-limit);
    return oldest === undefined
      ? 0
      : oldest + BUDGET_WINDOW_MS - performance.now();
  }

  function sendLayout(): void {
    const draft = store.get(draftBetsAtom);
    if (draft === null) {
      return;
    }
    const intervalMs =
      (sentAt.at(-1) ?? -Infinity) + LAYOUT_INTERVAL_MS - performance.now();
    // One that goes with a spin only leaves room for its ready.
    const waitMs = store.get(wantsSpinAtom)
      ? budgetWaitMs(MESSAGE_BUDGET - 1)
      : Math.max(intervalMs, budgetWaitMs(MESSAGE_BUDGET - SPIN_RESERVE));
    if (waitMs > 0) {
      timer = setTimeout(follow, waitMs);
      return;
    }
    send({ type: "setBets", bets: draft });
  }

  function sendReady(): void {
    const waitMs = budgetWaitMs(MESSAGE_BUDGET);
    if (waitMs > 0) {
      timer = setTimeout(follow, waitMs);
      return;
    }
    store.set(wantsSpinAtom, false);
    if (store.get(canSendReadyAtom)) {
      send({ type: "ready" });
    }
  }

  function follow(): void {
    clearTimeout(timer);
    if (isStopped) {
      return;
    }
    forgetShownDraft();
    if (!store.get(isBettingOpenAtom) || !store.get(canSendAtom)) {
      return;
    }
    if (store.get(wantsLeaveAtom)) {
      drop();
      if (!store.set(leaveForLobbyAtom)) {
        store.set(sendActionAtom, { type: "leave" });
      }
    } else if (store.get(isLayoutUnsentAtom)) {
      sendLayout();
    } else if (store.get(wantsSpinAtom)) {
      sendReady();
    }
  }

  // Once whatever changed is all in: a message settles what you sent before
  // the latest view has what it did, and what's given up on is dropped only
  // after it stops waiting for an answer. Either would be sent again.
  function followSoon(): void {
    if (isFollowing) {
      return;
    }
    isFollowing = true;
    queueMicrotask(() => {
      isFollowing = false;
      follow();
    });
  }

  const unsubscribes = [
    draftBetsAtom,
    wantsSpinAtom,
    wantsLeaveAtom,
    canSendAtom,
    isBettingOpenAtom,
    displayedBetsAtom,
  ].map((each) => store.sub(each, followSoon));

  function isOnItsWay(bets: Bets): boolean {
    const sent = store.get(sentMessageAtom);
    return (
      sent?.kind === "act" &&
      sent.action.type === "setBets" &&
      isSameBets(sent.action.bets, bets)
    );
  }

  function clearLate(): void {
    clearTimeout(lateTimer);
    store.set(isDraftLateAtom, false);
  }

  /** Leaves on the felt what the lock took, until the scene shows the lock too. */
  function lock(seq: number, isSpinning: boolean): void {
    const draft = store.get(draftBetsAtom);
    const locked = store.get(tableBetsAtom);
    // A layout already on its way gets a refusal of its own.
    const isLate =
      draft !== null && !isSameBets(draft, locked) && !isOnItsWay(draft);
    dropFor(draft === null ? null : locked);
    clearLate();
    store.set(isDraftLateAtom, isLate);
    // With no ball to land, nothing else would take it down.
    if (isLate && !isSpinning) {
      lateTimer = setTimeout(clearLate, REJECTION_MS);
    }
    store.set(spinSeqAtom, seq);
  }

  return {
    received(message) {
      if (message.kind === "rejected") {
        // A Leave still waiting hasn't been sent, so it isn't what's refused.
        dropBets(null);
      } else if (message.kind === "snapshot") {
        drop();
        clearLate();
        store.set(spinSeqAtom, 0);
      } else if (message.events.some(({ type }) => type === "betsLocked")) {
        lock(
          message.view.seq,
          message.events.some(({ type }) => type === "roundEnded"),
        );
      } else if (message.view.you === null) {
        drop();
      }
    },
    landed(events) {
      if (events.some(({ type }) => type === "betsLocked")) {
        store.set(draftBetsAtom, null);
      }
      if (events.some(({ type }) => type === "roundEnded")) {
        clearLate();
      }
    },
    gaveUp: drop,
    stop() {
      isStopped = true;
      clearTimeout(timer);
      clearTimeout(lateTimer);
      for (const unsubscribe of unsubscribes) {
        unsubscribe();
      }
    },
  };
}
