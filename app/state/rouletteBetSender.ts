import type { Store } from "jotai";

import type { Bets, ClientEvent } from "@aceface/engine/roulette";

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
  spinSeqAtom,
  tableBetsAtom,
  wantsSpinAtom,
} from "@/state/rouletteBets";
import { canSendAtom, sendActionAtom, sentMessageAtom } from "@/state/sending";

/** The least time between two layouts, or quick taps would pass the 20 messages in 10 seconds the table closes a socket for. */
export const LAYOUT_INTERVAL_MS = 700;

/** Sends the layout you build, and drops it when the table can't take it. */
export type BetSender = {
  /** Takes each message before the latest view has it. */
  received(message: ServerMessage): void;
  landed(events: ReadonlyArray<ClientEvent>): void;
  gaveUp(): void;
  stop(): void;
};

export function createBetSender(store: Store): BetSender {
  let lastSentAt = -Infinity;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isFollowing = false;
  let isStopped = false;

  /** Leaves this on the felt, or what the scene shows of the table's bets. */
  function dropFor(bets: Bets | null): void {
    store.set(draftBetsAtom, bets);
    store.set(betHistoryAtom, []);
    store.set(wantsSpinAtom, false);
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

  function sendLayout(): void {
    const draft = store.get(draftBetsAtom);
    if (draft === null) {
      return;
    }
    const waitMs = lastSentAt + LAYOUT_INTERVAL_MS - performance.now();
    if (waitMs > 0 && !store.get(wantsSpinAtom)) {
      timer = setTimeout(follow, waitMs);
      return;
    }
    lastSentAt = performance.now();
    store.set(sendActionAtom, { type: "setBets", bets: draft });
  }

  function sendReady(): void {
    store.set(wantsSpinAtom, false);
    if (store.get(canSendReadyAtom)) {
      store.set(sendActionAtom, { type: "ready" });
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
    if (store.get(isLayoutUnsentAtom)) {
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

  /** Leaves on the felt what the lock took, until the scene shows the lock too. */
  function lock(seq: number): void {
    const draft = store.get(draftBetsAtom);
    const locked = store.get(tableBetsAtom);
    // A layout already on its way gets a refusal of its own.
    const isLate =
      draft !== null && !isSameBets(draft, locked) && !isOnItsWay(draft);
    dropFor(draft === null ? null : locked);
    store.set(isDraftLateAtom, isLate);
    store.set(spinSeqAtom, seq);
  }

  return {
    received(message) {
      if (message.kind === "rejected") {
        drop();
      } else if (message.kind === "snapshot") {
        drop();
        store.set(isDraftLateAtom, false);
        store.set(spinSeqAtom, 0);
      } else if (message.events.some(({ type }) => type === "betsLocked")) {
        lock(message.view.seq);
      } else if (message.view.you === null) {
        drop();
      }
    },
    landed(events) {
      if (events.some(({ type }) => type === "betsLocked")) {
        store.set(draftBetsAtom, null);
      }
      if (events.some(({ type }) => type === "roundEnded")) {
        store.set(isDraftLateAtom, false);
      }
    },
    gaveUp: drop,
    stop() {
      isStopped = true;
      clearTimeout(timer);
      for (const unsubscribe of unsubscribes) {
        unsubscribe();
      }
    },
  };
}
