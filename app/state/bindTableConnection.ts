import type { Atom, Store } from "jotai";

import type {
  RoundSummary,
  SeatNumber,
  TableView,
} from "@aceface/engine/blackjack";
import {
  addSeatRound,
  addTableRound,
  NO_SEAT_STATS,
  NO_STRATEGY_STATS,
  NO_TABLE_STATS,
} from "@aceface/engine/blackjack";

import { soundPlayer } from "@/audio/soundPlayer";
import type { BlackjackTypes, TableConnection } from "@/connection/blackjack";
import { announcement } from "@/scene/blackjack/announce";
import { firstTurnHand, resultSounds } from "@/scene/blackjack/seatSounds";
import type { Timeline } from "@/scene/blackjack/timeline/timeline";
import { isSameSummary } from "@/scene/common/timeline/resultsHold";
import { bindTable } from "@/state/bindTable";
import type { GameBinding, GameSession } from "@/state/bindTable";
import { countSecondsLeft } from "@/state/countSecondsLeft";
import { wasAccepted } from "@/state/decisionAnswer";
import {
  countdownAtom,
  pendingDecisionAtom,
  secondsLeftAtom,
  timeWarningAtom,
} from "@/state/play";
import { heldSeat } from "@/state/seatHistory";
import type { HandsLeft, SeatHistory } from "@/state/seatHistory";
import { askedMarkerAtom, sentMessageAtom } from "@/state/sending";
import { announcementAtom, roundOpenAtom } from "@/state/table";
import {
  BLACKJACK_GAME_ATOMS,
  displayedViewAtom,
  lastRoundSeatAtom,
  seatStatsAtom,
  strategyStatsAtom,
  tableStatsAtom,
  tableViewAtom,
  timelineAtom,
} from "@/state/tableViews";
import { isAnswered, lastAwaitedSeq } from "@/state/yourEvents";

/** Whether the player at this seat has a hand in the round. A departed seat's hands belong to the player who left it. */
function hasHand({ round }: TableView, seat: SeatNumber): boolean {
  return (
    round !== null &&
    !round.departedSeats.includes(seat) &&
    round.hands.some((hand) => hand.seat === seat)
  );
}

/**
 * Whether it's the round it was before a dropped link. Views carry no round
 * id and hand ids start again each round, so the cards tell them apart: each
 * hand keeps its first one, even split.
 */
function isSameRound(
  before: NonNullable<TableView["round"]>,
  after: NonNullable<TableView["round"]>,
): boolean {
  return (
    before.dealer[0] === after.dealer[0] &&
    before.hands.every(({ id, seat, cards }) =>
      after.hands.some(
        (hand) =>
          hand.id === id && hand.seat === seat && hand.cards[0] === cards[0],
      ),
    )
  );
}

/** Whether a hand you left at this seat is in the round a dropped link comes back to. */
function isStillOut(
  before: TableView,
  after: TableView,
  seat: SeatNumber,
): boolean {
  if (after.round === null || !after.round.departedSeats.includes(seat)) {
    return false;
  }
  return before.round === null
    ? (before.seats[seat]?.betCents ?? null) !== null
    : isSameRound(before.round, after.round);
}

function isActing({ round }: TableView, handId: number): boolean {
  return (
    round !== null &&
    round.hands.some(({ id, status }) => id === handId && status === "acting")
  );
}

const HANDS_LEFT: HandsLeft<BlackjackTypes> = {
  hasHand,
  isStillOut,
  roundEndSeq(view, events) {
    const roundEnd = events.find((event) => event.type === "roundEnded");
    return roundEnd?.seq ?? (view.round === null ? view.seq : null);
  },
};

/** Puts back what's blackjack's and belongs to one connection. */
function reset(store: Store): void {
  store.set(timelineAtom, null);
  store.set(tableViewAtom, null);
  store.set(displayedViewAtom, null);
  store.set(lastRoundSeatAtom, null);
  store.set(seatStatsAtom, NO_SEAT_STATS);
  store.set(tableStatsAtom, NO_TABLE_STATS);
  store.set(strategyStatsAtom, NO_STRATEGY_STATS);
  store.set(pendingDecisionAtom, null);
  store.set(secondsLeftAtom, null);
  store.set(timeWarningAtom, null);
}

/** Keeps the last round, the stats, what's announced, your seat's sounds, your decisions and the countdown for one connection. */
function startSession(
  store: Store,
  timeline: Timeline,
  seatHistory: SeatHistory<BlackjackTypes>,
): GameSession<BlackjackTypes> {
  store.set(timelineAtom, timeline);
  const stopCounting = countSecondsLeft(store, {
    countdown: countdownAtom,
    secondsLeft: secondsLeftAtom,
    timeWarning: timeWarningAtom,
  });
  // The last round the scene has shown, which it stops showing once cleared.
  let lastRoundShown: RoundSummary | null = null;
  const seatAt = (seq: number) => seatHistory.seatAt(seq);
  // Your hand whose turn has come but hasn't sounded.
  let turnHand: number | null = null;
  // With reduced motion a turn lands before the table takes an action on it.
  // The latest view says so first when it's over, as when you've left the hand.
  const soundTurnOnceOpen = () => {
    if (turnHand === null || !store.get(roundOpenAtom)) {
      return;
    }
    const view = store.get(tableViewAtom);
    if (view !== null && isActing(view, turnHand)) {
      soundPlayer.play("your-turn");
    }
    turnHand = null;
  };
  const stopHearingOpen = store.sub(roundOpenAtom, soundTurnOnceOpen);
  // Both are set only once you've sent something, by a button or a key.
  const clickOnceSet = (asked: Atom<unknown>) =>
    store.sub(asked, () => {
      if (store.get(asked) !== null) {
        soundPlayer.play("ui-click");
      }
    });
  const stopHearingSent = clickOnceSet(sentMessageAtom);
  const stopHearingMarker = clickOnceSet(askedMarkerAtom);
  return {
    received(message) {
      // Here, since the round opens before the store has the message's view.
      if (
        message.kind === "snapshot" ||
        (message.kind === "update" &&
          turnHand !== null &&
          !isActing(message.view, turnHand))
      ) {
        turnHand = null;
      }
      // A round that ended unseen is taken as your seat's. A view doesn't say
      // who sat there.
      if (
        message.kind === "snapshot" &&
        !isSameSummary(lastRoundShown, message.view.lastRound)
      ) {
        store.set(lastRoundSeatAtom, heldSeat(message.view));
      }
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
    },
    landed(view, landed) {
      if (view.lastRound !== null || view.round !== null) {
        lastRoundShown = view.lastRound;
      }
      for (const { event } of landed) {
        if (event.type !== "roundEnded") {
          continue;
        }
        const { summary, seq } = event;
        const seat = seatHistory.seatAt(seq);
        store.set(tableStatsAtom, (stats) => addTableRound(stats, summary));
        store.set(lastRoundSeatAtom, seat);
        if (seat !== null) {
          store.set(seatStatsAtom, (stats) =>
            addSeatRound(stats, summary, seat),
          );
        }
      }
      for (const sound of resultSounds(landed, seatAt)) {
        soundPlayer.play(sound);
      }
      turnHand = firstTurnHand(landed, seatAt) ?? turnHand;
      soundTurnOnceOpen();
      const text = announcement(landed, seatAt);
      if (text !== null) {
        // Counted from the store's last id, so a rebinding never reuses one.
        const id = (store.get(announcementAtom)?.id ?? 0) + 1;
        store.set(announcementAtom, { id, text });
      }
    },
    gaveUp: () => store.set(pendingDecisionAtom, null),
    stop() {
      stopCounting();
      stopHearingOpen();
      stopHearingSent();
      stopHearingMarker();
    },
  };
}

function blackjackBinding(timeline: Timeline): GameBinding<BlackjackTypes> {
  return {
    atoms: BLACKJACK_GAME_ATOMS,
    setLatestView: (store, view) => store.set(tableViewAtom, view),
    setDisplayedView: (store, view) => store.set(displayedViewAtom, view),
    reset,
    opensAt: (view) => view.round?.opensAt ?? null,
    isAnswered,
    lastAwaitedSeq,
    releasedSeat: (event) =>
      event.type === "seatReleased" ? event.seat : null,
    unlockedBetCents: (latest, displayed, seat) =>
      latest.round === null ? (displayed?.seats[seat]?.betCents ?? 0) : 0,
    handsLeft: HANDS_LEFT,
    start: (store, seatHistory) => startSession(store, timeline, seatHistory),
  };
}

/** Binds a blackjack table's connection and its timeline to the store. */
export function bindTableConnection(
  store: Store,
  connection: TableConnection,
  timeline: Timeline,
): () => void {
  return bindTable(store, connection, timeline, blackjackBinding(timeline));
}
